/* =========================================================================
   West Coast Plant Project — Google Play Billing (TWA Digital Goods API)
   - Detects Android Play Store TWA runtime & Digital Goods Service
   - Launches native Google Play subscription checkout via PaymentRequest
   - Verifies & acknowledges purchase tokens with /api/billing/google-play/*
   - Syncs subscriptions across Android app and www.plantproject.ca
   ========================================================================= */
(function (global) {
  "use strict";

  var PLAY_BILLING_METHOD = "https://play.google.com/billing";
  var DEFAULT_SKUS = { month: "pro_monthly", year: "pro_yearly" };

  function detectTwa() {
    try {
      var params = new URLSearchParams(global.location.search || "");
      var viaParam = params.get("source") === "twa";
      var viaRef =
        typeof document !== "undefined" &&
        typeof document.referrer === "string" &&
        document.referrer.indexOf("android-app://") === 0;
      if (viaParam || viaRef) {
        global.sessionStorage.setItem("wcpp_is_twa", "1");
        return true;
      }
      if (global.sessionStorage.getItem("wcpp_is_twa") === "1") {
        return true;
      }
    } catch (_) {}
    return false;
  }

  var _servicePromise = null;
  function getService() {
    if (typeof global.getDigitalGoodsService !== "function") {
      return Promise.resolve(null);
    }
    if (!_servicePromise) {
      _servicePromise = global
        .getDigitalGoodsService(PLAY_BILLING_METHOD)
        .catch(function () {
          return null;
        });
    }
    return _servicePromise;
  }

  function formatPlayPrice(priceObj) {
    if (!priceObj || typeof priceObj.value === "undefined") return null;
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: priceObj.currency || "CAD",
      }).format(Number(priceObj.value));
    } catch (_) {
      return (priceObj.currency || "CAD") + " " + String(priceObj.value);
    }
  }

  async function loadCatalog(skus) {
    var cfg = skus || DEFAULT_SKUS;
    var service = await getService();
    if (!service || typeof service.getDetails !== "function") {
      return { available: false, details: {} };
    }
    try {
      var items = await service.getDetails([cfg.month, cfg.year]);
      var map = {};
      if (Array.isArray(items)) {
        items.forEach(function (it) {
          if (it && it.itemId) {
            map[it.itemId] = {
              itemId: it.itemId,
              title: it.title || "",
              description: it.description || "",
              priceText: formatPlayPrice(it.price),
              rawPrice: it.price || null,
            };
          }
        });
      }
      return { available: true, details: map };
    } catch (_) {
      return { available: true, details: {} };
    }
  }

  async function subscribe(interval, skus) {
    var cfg = skus || DEFAULT_SKUS;
    var sku = interval === "month" ? cfg.month : cfg.year;
    var service = await getService();
    if (!service || typeof global.PaymentRequest !== "function") {
      throw new Error(
        "Google Play Billing is only available when installed from Google Play on Android.",
      );
    }

    var paymentMethods = [
      {
        supportedMethods: PLAY_BILLING_METHOD,
        data: { sku: sku },
      },
    ];
    // PaymentRequest requires a placeholder total; Google Play renders the real Play Console price
    var paymentDetails = {
      total: {
        label: "Plant Project Pro",
        amount: {
          currency: "CAD",
          value: interval === "month" ? "6.00" : "49.00",
        },
      },
    };

    var request = new global.PaymentRequest(paymentMethods, paymentDetails);
    var response = await request.show();
    var token =
      response && response.details && response.details.purchaseToken
        ? String(response.details.purchaseToken)
        : "";

    if (!token) {
      try {
        await response.complete("fail");
      } catch (_) {}
      throw new Error("Google Play did not return a purchase token.");
    }

    var verifyRes = await fetch("/api/billing/google-play/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purchaseToken: token, productId: sku }),
    });
    var data = await verifyRes.json().catch(function () {
      return {};
    });

    if (!verifyRes.ok) {
      try {
        await response.complete("fail");
      } catch (_) {}
      throw new Error(
        data.error || "Could not verify your Google Play subscription.",
      );
    }

    try {
      await response.complete("success");
    } catch (_) {}

    return data;
  }

  async function restorePurchases() {
    var service = await getService();
    if (!service || typeof service.listPurchases !== "function") {
      throw new Error(
        "Google Play purchase restore is only available inside the Android Play Store app.",
      );
    }

    var purchases = await service.listPurchases();
    var normalized = Array.isArray(purchases)
      ? purchases
          .filter(function (p) {
            return p && p.purchaseToken;
          })
          .map(function (p) {
            return {
              purchaseToken: String(p.purchaseToken),
              itemId: p.itemId ? String(p.itemId) : null,
            };
          })
      : [];

    var res = await fetch("/api/billing/google-play/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purchases: normalized }),
    });
    var data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      throw new Error(data.error || "Could not sync Google Play purchases.");
    }
    return data;
  }

  async function isPlayBillingAvailable() {
    var service = await getService();
    return Boolean(service && typeof global.PaymentRequest === "function");
  }

  global.WCPPPlayBilling = {
    isTwa: detectTwa,
    isPlayBillingAvailable: isPlayBillingAvailable,
    loadCatalog: loadCatalog,
    subscribe: subscribe,
    restorePurchases: restorePurchases,
  };
})(window);
