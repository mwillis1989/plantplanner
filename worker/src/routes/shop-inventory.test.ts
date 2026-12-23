import { describe, expect, it } from "vitest";
import app from "../index";
import { createSqliteD1 } from "../test-utils/sqlite-d1";
import {
  commitOrderStock,
  genusKey,
  importLegacyRecords,
  isPaidStatus,
  listInventory,
  matchLatinsInShop,
  matchPlantInShop,
  speciesKey,
  toPublicItem,
  upsertInventoryItem,
} from "../lib/shop-inventory";

const LEGACY = [
  { Plant_ID: "LP-NOOTKA-1G", Plant_Name: "Nootka Rose", Latin_Name: "Rosa nutkana", Category: "Native Plant", Pot_Size_Format: "1-Gallon Pot", Price_CAD: "12.00", Available_Qty: "8", Allow_PreOrder: "No", Ready_Window: "Spring–Fall Pickup" },
  { Plant_ID: "LP-YARROW-4P", Plant_Name: "Yarrow", Latin_Name: "Achillea millefolium", Pot_Size_Format: "4-inch Pot", Price_CAD: "6.00", Available_Qty: "5", Allow_PreOrder: "No" },
  { Plant_ID: "LP-CAMAS-4P", Plant_Name: "Great Camas", Latin_Name: "Camassia leichtlinii", Pot_Size_Format: "4-inch Pot", Price_CAD: "8.00", Available_Qty: "0", Allow_PreOrder: "Yes" },
  { Plant_ID: "LP-GARRYOAK-1G", Plant_Name: "Garry Oak", Latin_Name: "Quercus garryana", Price_CAD: "16.00", Available_Qty: "0", Allow_PreOrder: "No" },
  { Plant_ID: "", Plant_Name: "Broken row" },
];

async function seededDb() {
  const db = createSqliteD1(["0014_plant_orders.sql", "0020_shop_inventory.sql"]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const n = await importLegacyRecords(db as any, LEGACY, "test");
  return { db, n };
}

describe("shop inventory keys", () => {
  it("normalises Latin names to species and genus keys", () => {
    expect(speciesKey("Rosa nutkana 'Cantab'")).toBe("rosa nutkana");
    expect(speciesKey("Fragaria × ananassa")).toBe("fragaria x ananassa");
    expect(speciesKey("Mahonia aquifolium (Pursh) Nutt.")).toBe("mahonia aquifolium");
    expect(genusKey("Quercus garryana")).toBe("quercus");
  });

  it("recognises paid statuses but not refunds or unpaid", () => {
    expect(isPaidStatus("Paid (Stripe) — Ready for Pickup")).toBe(true);
    expect(isPaidStatus("Paid — Ready for Pickup")).toBe(true);
    expect(isPaidStatus("Picked Up")).toBe(true);
    expect(isPaidStatus("Pending e-Transfer")).toBe(false);
    expect(isPaidStatus("Refunded — Paid back")).toBe(false);
  });
});

describe("shop inventory D1 storage", () => {
  it("imports legacy sheet rows, skipping unusable ones, with legacy-shaped public output", async () => {
    const { db, n } = await seededDb();
    expect(n).toBe(4);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await listInventory(db as any);
    const nootka = rows.find((r) => r.plant_id === "LP-NOOTKA-1G")!;
    expect(nootka.price_cents).toBe(1200);
    expect(nootka.available_qty).toBe(8);
    expect(toPublicItem(nootka)).toMatchObject({ Price_CAD: "12.00", Available_Qty: "8", Availability_Status: "In Stock" });
    const camas = rows.find((r) => r.plant_id === "LP-CAMAS-4P")!;
    expect(toPublicItem(camas).Availability_Status).toBe("Pre-Order");
  });

  it("matches identified plants by species, then genus, and insect host lists", async () => {
    const { db } = await seededDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    const exact = await matchPlantInShop(anyDb, "Rosa nutkana");
    expect(exact.matchType).toBe("species");
    expect(exact.rows[0].plant_id).toBe("LP-NOOTKA-1G");
    const genus = await matchPlantInShop(anyDb, "Rosa gymnocarpa");
    expect(genus.matchType).toBe("genus");
    const none = await matchPlantInShop(anyDb, "Thuja plicata");
    expect(none.matchType).toBe("none");
    const hosts = await matchLatinsInShop(anyDb, ["Achillea millefolium", "Salix arctica", "Quercus garryana"]);
    expect(hosts.map((h) => h.plant_id)).toEqual(["LP-YARROW-4P", "LP-GARRYOAK-1G"]);
  });

  it("reports previous qty on admin edit so restocks can be detected", async () => {
    const { db } = await seededDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await upsertInventoryItem(db as any, { Plant_ID: "LP-GARRYOAK-1G", Available_Qty: "3" }, "admin@test");
    expect(res?.previousQty).toBe(0);
    expect(res?.row.available_qty).toBe(3);
    expect(res?.row.price_cents).toBe(1600); // untouched fields preserved
  });

  it("commits stock exactly once per paid order and skips pre-order lines", async () => {
    const { db } = await seededDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    await anyDb
      .prepare(
        "INSERT INTO shop_orders (order_id, customer_name, customer_contact, items_json) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "WCPP-T1",
        "Tester",
        "t@example.com",
        JSON.stringify([
          { id: "LP-NOOTKA-1G", qty: 3, orderMode: "In-Stock" },
          { id: "LP-CAMAS-4P", qty: 2, orderMode: "Pre-Order" },
        ]),
      )
      .run();
    expect(await commitOrderStock(anyDb, "WCPP-T1", "test")).toBe(true);
    expect(await commitOrderStock(anyDb, "WCPP-T1", "test")).toBe(false);
    const rows = await listInventory(anyDb);
    expect(rows.find((r) => r.plant_id === "LP-NOOTKA-1G")!.available_qty).toBe(5);
    expect(rows.find((r) => r.plant_id === "LP-CAMAS-4P")!.available_qty).toBe(0);
  });
});

describe("POST /api/shop/orders uses server-side prices", () => {
  function env(db: unknown) {
    return { DB: db, ASSETS: { fetch: async () => new Response("[]") } } as Record<string, unknown>;
  }
  async function order(db: unknown, items: unknown[]) {
    return app.request(
      "https://www.plantproject.ca/api/shop/orders",
      {
        method: "POST",
        headers: { Origin: "https://www.plantproject.ca", "Content-Type": "application/json", "cf-connecting-ip": `10.0.0.${Math.floor(Math.random() * 200)}` },
        body: JSON.stringify({ customerName: "Tester", customerContact: "t@example.com", paymentMethod: "etransfer", items }),
      },
      env(db),
    );
  }

  it("ignores a tampered client price for known SKUs", async () => {
    const { db } = await seededDb();
    const res = await order(db, [{ id: "LP-NOOTKA-1G", name: "Nootka Rose", price: 0.01, qty: 2 }]);
    expect(res.status).toBe(201);
    const data = (await res.json()) as { totals: { subtotalCents: number } };
    expect(data.totals.subtotalCents).toBe(2400);
  });

  it("rejects sold-out plants that don't allow pre-orders, and over-quantity requests", async () => {
    const { db } = await seededDb();
    const sold = await order(db, [{ id: "LP-GARRYOAK-1G", name: "Garry Oak", price: 16, qty: 1 }]);
    expect(sold.status).toBe(409);
    const tooMany = await order(db, [{ id: "LP-YARROW-4P", name: "Yarrow", price: 6, qty: 9 }]);
    expect(tooMany.status).toBe(409);
    expect(((await tooMany.json()) as { error: string }).error).toContain("Only 5");
  });

  it("keeps $0 custom requests and converts sold-out pre-order SKUs to Pre-Order", async () => {
    const { db } = await seededDb();
    const res = await order(db, [
      { id: "CUSTOM-PLAN-1", name: "Salmonberry (Saved Garden Plan Request)", price: 99, qty: 1, orderMode: "Pre-Order" },
      { id: "LP-CAMAS-4P", name: "Great Camas", price: 8, qty: 2 },
    ]);
    expect(res.status).toBe(201);
    const data = (await res.json()) as { totals: { subtotalCents: number }; status: string };
    expect(data.totals.subtotalCents).toBe(1600);
    expect(data.status).toBe("Pre-Order — Reserved");
  });
});
