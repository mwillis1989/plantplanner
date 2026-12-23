/**
 * Step-by-step "Add to My Garden" setup sheet launched from insect-id.html.
 * Saves to /api/saved-plants + PATCH /api/saved-plants/:id and links to /my-plants.html.
 */
(function (global) {
  var SPOTS = [
    { name: "Front Yard", type: "outdoor" },
    { name: "Backyard", type: "outdoor" },
    { name: "Veggie Bed", type: "outdoor" },
    { name: "Flower Bed", type: "outdoor" },
    { name: "Patio", type: "outdoor" },
    { name: "Balcony", type: "outdoor" },
    { name: "Sunny Window", type: "indoor" },
    { name: "Living Room", type: "indoor" },
  ];

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function open(plant) {
    var existing = document.getElementById("wcppAddGardenModal");
    if (existing) existing.remove();

    var state = {
      step: 0,
      siteName: "Backyard",
      siteType: "outdoor",
      light: "part_sun",
      planting: "ground",
      plantedAt: new Date().toISOString().slice(0, 10),
      lastWateredAt: new Date().toISOString().slice(0, 10),
      nickname: "",
    };

    var modal = document.createElement("div");
    modal.id = "wcppAddGardenModal";
    modal.className = "id-viewfinder";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML =
      '<div style="background:#fff;color:#163324;width:min(440px,94vw);border-radius:18px;padding:1.25rem;max-height:88vh;overflow-y:auto;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">' +
      '<strong style="font-family:var(--wcpp-serif);font-size:1.1rem;">Add ' + esc(plant.commonName || "Plant") + "</strong>" +
      '<button type="button" id="agClose" class="id-btn id-btn--ghost id-btn--sm" aria-label="Close">✕</button>' +
      "</div>" +
      '<div id="agBody"></div>' +
      "</div>";
    document.body.appendChild(modal);
    modal.querySelector("#agClose").addEventListener("click", function () { modal.remove(); });

    var body = modal.querySelector("#agBody");

    function renderStep() {
      if (state.step === 0) {
        body.innerHTML =
          '<p class="id-care-sub">Step 1 of 4 · Where is it growing?</p>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45rem;margin-bottom:0.75rem;">' +
          SPOTS.map(function (sp) {
            return (
              '<button type="button" class="id-shot-chip" data-spot="' + esc(sp.name) + '" data-stype="' + sp.type + '" aria-pressed="' + (state.siteName === sp.name ? "true" : "false") + '">' +
              esc(sp.name) + "</button>"
            );
          }).join("") +
          "</div>" +
          '<input id="agCustomSpot" type="text" placeholder="Or type a custom spot…" style="width:100%;padding:0.5rem;border:1px solid #c5d8cb;border-radius:10px;margin-bottom:0.85rem;">' +
          '<button type="button" id="agNext" class="id-btn id-btn--primary" style="width:100%;">Next</button>';
        body.querySelectorAll("[data-spot]").forEach(function (b) {
          b.addEventListener("click", function () {
            state.siteName = b.getAttribute("data-spot");
            state.siteType = b.getAttribute("data-stype");
            renderStep();
          });
        });
        body.querySelector("#agNext").addEventListener("click", function () {
          var c = body.querySelector("#agCustomSpot").value.trim();
          if (c) state.siteName = c;
          state.step = 1;
          renderStep();
        });
      } else if (state.step === 1) {
        body.innerHTML =
          '<p class="id-care-sub">Step 2 of 4 · How much light does this spot get?</p>' +
          '<div style="display:flex;flex-direction:column;gap:0.45rem;margin-bottom:0.85rem;">' +
          [["full_sun", "Full Sun (6+ hours direct sun)"], ["part_sun", "Part Sun / Part Shade"], ["shade", "Shade (little direct sun)"]].map(function (opt) {
            return '<button type="button" class="id-shot-chip" data-light="' + opt[0] + '" aria-pressed="' + (state.light === opt[0] ? "true" : "false") + '">' + opt[1] + "</button>";
          }).join("") +
          "</div>" +
          '<div style="display:flex;gap:0.5rem;"><button type="button" id="agBack" class="id-btn id-btn--secondary">Back</button>' +
          '<button type="button" id="agNext" class="id-btn id-btn--primary" style="flex:1;">Next</button></div>';
        body.querySelectorAll("[data-light]").forEach(function (b) {
          b.addEventListener("click", function () { state.light = b.getAttribute("data-light"); renderStep(); });
        });
        body.querySelector("#agBack").addEventListener("click", function () { state.step = 0; renderStep(); });
        body.querySelector("#agNext").addEventListener("click", function () { state.step = 2; renderStep(); });
      } else if (state.step === 2) {
        body.innerHTML =
          '<p class="id-care-sub">Step 3 of 4 · Potted or planted in the ground?</p>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-bottom:0.85rem;">' +
          '<button type="button" class="id-shot-chip" data-pl="pot" aria-pressed="' + (state.planting === "pot" ? "true" : "false") + '">In a Pot</button>' +
          '<button type="button" class="id-shot-chip" data-pl="ground" aria-pressed="' + (state.planting === "ground" ? "true" : "false") + '">In the Ground</button>' +
          "</div>" +
          '<div style="display:flex;gap:0.5rem;"><button type="button" id="agBack" class="id-btn id-btn--secondary">Back</button>' +
          '<button type="button" id="agNext" class="id-btn id-btn--primary" style="flex:1;">Next</button></div>';
        body.querySelectorAll("[data-pl]").forEach(function (b) {
          b.addEventListener("click", function () { state.planting = b.getAttribute("data-pl"); renderStep(); });
        });
        body.querySelector("#agBack").addEventListener("click", function () { state.step = 1; renderStep(); });
        body.querySelector("#agNext").addEventListener("click", function () { state.step = 3; renderStep(); });
      } else if (state.step === 3) {
        body.innerHTML =
          '<p class="id-care-sub">Step 4 of 4 · Optional nickname &amp; save</p>' +
          '<label style="display:block;font-size:0.8125rem;font-weight:700;margin-bottom:0.3rem;">Nickname (optional)</label>' +
          '<input id="agNick" type="text" placeholder="e.g., Front Fence Rose" style="width:100%;padding:0.5rem;border:1px solid #c5d8cb;border-radius:10px;margin-bottom:0.85rem;">' +
          '<div style="display:flex;gap:0.5rem;"><button type="button" id="agBack" class="id-btn id-btn--secondary">Back</button>' +
          '<button type="button" id="agSave" class="id-btn id-btn--primary" style="flex:1;">Save to My Plants</button></div>';
        body.querySelector("#agBack").addEventListener("click", function () { state.step = 2; renderStep(); });
        body.querySelector("#agSave").addEventListener("click", async function () {
          var saveBtn = body.querySelector("#agSave");
          saveBtn.disabled = true;
          saveBtn.textContent = "Saving…";
          state.nickname = body.querySelector("#agNick").value.trim();
          try {
            var r1 = await fetch("/api/saved-plants", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                plantId: plant.plantId || plant.latinName || plant.commonName,
                commonName: plant.commonName,
                latinName: plant.latinName,
                category: "native",
                nickname: state.nickname || undefined,
              }),
            });
            var j1 = await r1.json();
            var savedId = (j1 && j1.plant && j1.plant.id) || j1.id;
            if (savedId) {
              await fetch("/api/saved-plants/" + encodeURIComponent(savedId), {
                method: "PATCH",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  siteName: state.siteName,
                  siteType: state.siteType,
                  light: state.light,
                  planting: state.planting,
                  plantedAt: state.plantedAt,
                  lastWateredAt: state.lastWateredAt,
                  nickname: state.nickname,
                }),
              });
            }
            body.innerHTML =
              '<p style="font-weight:800;font-size:1rem;color:#1b4332;margin:0 0 0.4rem;">' + esc(plant.commonName || "Plant") + " added to " + esc(state.siteName) + "!</p>" +
              '<p class="id-care-sub">We&rsquo;ve created a weather-adjusted care schedule for this spot.</p>' +
              '<div style="display:flex;gap:0.5rem;margin-top:0.85rem;">' +
              '<button type="button" id="agDoneClose" class="id-btn id-btn--secondary">Close</button>' +
              '<a href="/my-plants.html" class="id-btn id-btn--primary" style="flex:1;text-align:center;">Go to My Plants →</a>' +
              "</div>";
            body.querySelector("#agDoneClose").addEventListener("click", function () { modal.remove(); });
          } catch (_) {
            saveBtn.disabled = false;
            saveBtn.textContent = "Save to My Plants";
          }
        });
      }
    }

    renderStep();
  }

  global.WCPPAddGarden = { open: open };
})(window);
