/*!
 * ReeF Mini App SDK, protocol version 1.
 *
 * Load this in a web page and, when ReeF opens that page as a mini app, the
 * page can ask ReeF who the user is and ask the user to sign.
 *
 *   <script src="https://intodreef.xyz/miniapp/sdk.js"></script>
 *   const ctx = await reef.ready();          // tell ReeF the page has loaded
 *   const { address } = await reef.connect(); // the user agrees to share their address
 *   await reef.signAndExecuteTransaction({ transaction: tx });
 *
 * It also registers ReeF as a Sui wallet (Wallet Standard), so an app built
 * with @mysten/dapp-kit sees "ReeF" in its wallet list with no other change.
 *
 * Outside ReeF nothing happens: reef.isInReef is false, calls reject with
 * code "not_in_reef", and no wallet is registered.
 *
 * No dependencies. Works as a classic script (window.reef) and from
 * sdk.mjs as a module. Spec: https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || window.reef) return;

  var PROTOCOL = 1;
  /** The ReeF hosts this page will talk to. Anything else that frames the page is ignored. */
  var hosts = ["https://intodreef.xyz"];
  var hostOrigin = null;
  var nextId = 1;
  var pending = {};
  var listeners = {};
  var context = null;
  var account = null;
  // Inside ReeF's phone app the page isn't framed. The app puts this script into the page it
  // is showing and talks to it over the app's own bridge, with a token only that page was given.
  var native = null;
  if (window.__REEF_NATIVE__ && window.ReactNativeWebView && window.top === window) {
    native = window.__REEF_NATIVE__;
    try {
      delete window.__REEF_NATIVE__;
    } catch (e) {
      /* left in place: it is only a token for this page */
    }
  }
  var framed = Boolean(native) || (window.parent && window.parent !== window);

  function ReefError(code, message, digest) {
    var e = new Error(message || code);
    e.name = "ReefError";
    e.code = code;
    if (digest) e.digest = digest;
    return e;
  }

  function isLocal(origin) {
    return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  }
  function trusted(origin) {
    // A page being developed on this computer may be hosted by a ReeF running on this computer.
    return hosts.indexOf(origin) !== -1 || (isLocal(origin) && isLocal(window.location.origin));
  }

  function emit(name, data) {
    (listeners[name] || []).slice().forEach(function (fn) {
      try {
        fn(data);
      } catch (e) {
        setTimeout(function () {
          throw e;
        });
      }
    });
  }

  if (native) {
    // Only the app can call this: a web page can't run script in another page, and the page's
    // own scripts can't replace it.
    Object.defineProperty(window, "__reefNativeReceive", {
      value: function (json) {
        var m = null;
        try {
          m = JSON.parse(json);
        } catch (e) {
          return;
        }
        if (m && m.reef === PROTOCOL) receive(m);
      },
    });
  } else {
    window.addEventListener("message", function (ev) {
      var m = ev.data;
      if (!m || m.reef !== PROTOCOL || ev.source !== window.parent) return;
      if (!trusted(ev.origin)) return;
      if (hostOrigin && ev.origin !== hostOrigin) return;
      hostOrigin = ev.origin;
      receive(m);
    });
  }

  function receive(m) {
    if (m.event) {
      if (m.event === "accountChanged") {
        account = m.data || null;
        if (context) context.user = account;
        walletAccountsChanged();
      }
      if (m.event === "themeChanged" && context) context.theme = m.data;
      emit(m.event, m.data);
      return;
    }
    var p = pending[m.id];
    if (!p) return;
    delete pending[m.id];
    if (m.error) p.reject(ReefError(m.error.code, m.error.message, m.error.digest));
    else p.resolve(m.result);
  }

  function call(method, params) {
    if (!framed) return Promise.reject(ReefError("not_in_reef", "This page isn't open inside ReeF."));
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      // The first message goes out before the host is known, so it carries nothing private.
      // After that, messages are addressed to the host alone.
      if (native) window.ReactNativeWebView.postMessage(JSON.stringify({ reef: PROTOCOL, id: id, method: method, params: params || {}, token: native.token }));
      else window.parent.postMessage({ reef: PROTOCOL, id: id, method: method, params: params || {} }, hostOrigin || "*");
      if (method === "hello") {
        setTimeout(function () {
          if (!pending[id]) return;
          delete pending[id];
          reject(ReefError("not_in_reef", "No ReeF host answered."));
        }, 3000);
      }
    });
  }

  var hello = null;
  function handshake() {
    if (!hello) {
      hello = call("hello", { sdk: "1.0.0", url: window.location.href }).then(function (ctx) {
        context = ctx;
        // The app's own networks (its manifest), first one first: a wallet library
        // that isn't told a chain takes the account's first.
        if (Array.isArray(ctx.networks) && ctx.networks.length) {
          CHAINS = ctx.networks.map(function (n) {
            return "sui:" + n;
          });
        }
        account = ctx.user || null;
        if (account) walletAccountsChanged();
        return ctx;
      });
      hello.catch(function () {
        hello = null;
      });
    }
    return hello;
  }
  function after(method, params) {
    return handshake().then(function () {
      return call(method, params);
    });
  }

  // ---- bytes
  function toBase64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function fromBase64(b64) {
    var s = atob(b64);
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  /** A transaction as JSON: a string, or anything with toJSON() (a @mysten/sui Transaction). */
  function transactionJson(tx) {
    if (typeof tx === "string") return Promise.resolve(tx);
    if (tx && typeof tx.toJSON === "function") {
      return Promise.resolve(tx.toJSON()).then(function (j) {
        return typeof j === "string" ? j : JSON.stringify(j);
      });
    }
    return Promise.reject(ReefError("invalid_request", "transaction must be a Transaction or its JSON."));
  }
  function chainOf(input) {
    var chain = input && input.chain;
    if (chain) return chain;
    // Not told: the network the user's wallet is on if the app runs there, else the app's first.
    var wanted = context && context.network ? "sui:" + context.network : "sui:mainnet";
    return CHAINS.indexOf(wanted) !== -1 ? wanted : CHAINS[0];
  }

  var reef = {
    version: "1.0.0",
    protocol: PROTOCOL,
    /** True when the page is framed, or open in ReeF's phone app. Whether the frame is ReeF is known once ready() resolves. */
    isInReef: framed,
    /** Add host origins to trust (a self-hosted or staging ReeF). Call before ready(). */
    init: function (options) {
      if (options && Array.isArray(options.hosts)) {
        options.hosts.forEach(function (h) {
          if (typeof h === "string" && hosts.indexOf(h) === -1) hosts.push(h.replace(/\/+$/, ""));
        });
      }
      return reef;
    },
    /** Tell ReeF the page has loaded (it hides its loading screen) and get the context. */
    ready: function () {
      return handshake().then(function (ctx) {
        return call("ready").then(function () {
          return ctx;
        });
      });
    },
    /** { host, network, theme, user: { address, publicKey } | null }. user is null until connect(). */
    getContext: function () {
      return handshake().then(function () {
        return context;
      });
    },
    /** Ask the user to share their wallet address with this app. Remembered per app. */
    connect: function () {
      return after("connect").then(function (user) {
        account = user;
        if (context) context.user = user;
        walletAccountsChanged();
        return user;
      });
    },
    /** message: Uint8Array or string. Resolves { bytes, signature } (both base64). */
    signPersonalMessage: function (input) {
      var message = input && input.message !== undefined ? input.message : input;
      var bytes = typeof message === "string" ? new TextEncoder().encode(message) : message;
      if (!(bytes instanceof Uint8Array)) return Promise.reject(ReefError("invalid_request", "message must be a string or Uint8Array."));
      return after("signPersonalMessage", { message: toBase64(bytes) });
    },
    /** Resolves { bytes, signature }. The user reviews the transaction in ReeF first. */
    signTransaction: function (input) {
      return transactionJson(input && input.transaction).then(function (json) {
        return after("signTransaction", { transaction: json, chain: chainOf(input) });
      });
    },
    /** Resolves { digest, bytes, signature, effects }. ReeF signs and sends it. */
    signAndExecuteTransaction: function (input) {
      return transactionJson(input && input.transaction).then(function (json) {
        return after("signAndExecuteTransaction", { transaction: json, chain: chainOf(input) });
      });
    },
    /** Open a link outside the mini app (a new tab). */
    openUrl: function (url) {
      return after("openUrl", { url: String(url) });
    },
    /** Close the mini app. */
    close: function () {
      return after("close");
    },
    /** Events: "accountChanged" (user or null), "themeChanged" ("light" | "dark"). Returns an unsubscribe function. */
    on: function (name, fn) {
      (listeners[name] = listeners[name] || []).push(fn);
      return function () {
        listeners[name] = (listeners[name] || []).filter(function (f) {
          return f !== fn;
        });
      };
    },
  };

  // ---- ReeF as a Sui wallet (Wallet Standard), so dapp-kit apps work unchanged
  var CHAINS = ["sui:mainnet", "sui:testnet"];
  var ICON =
    "data:image/svg+xml;base64," +
    btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0A84FF"/><path fill="#fff" d="M32 10c4 8 6 12 14 14-8 2-10 6-14 14-4-8-6-12-14-14 8-2 10-6 14-14zm0 26c2 5 4 7 9 9-5 2-7 4-9 9-2-5-4-7-9-9 5-2 7-4 9-9z"/></svg>',
    );
  var walletListeners = [];
  var walletAccounts = [];

  function toWalletAccount(user) {
    return {
      address: user.address,
      publicKey: user.publicKey ? fromBase64(user.publicKey) : new Uint8Array(),
      chains: CHAINS,
      features: ["sui:signPersonalMessage", "sui:signTransaction", "sui:signAndExecuteTransaction"],
      label: "ReeF",
    };
  }
  function walletAccountsChanged() {
    var same = walletAccounts.length === (account ? 1 : 0) && (!account || walletAccounts[0].address === account.address);
    if (same) return;
    walletAccounts = account ? [toWalletAccount(account)] : [];
    walletListeners.slice().forEach(function (fn) {
      fn({ accounts: walletAccounts });
    });
  }

  var standardWallet = {
    version: "1.0.0",
    name: "ReeF",
    icon: ICON,
    get chains() {
      return CHAINS;
    },
    get accounts() {
      return walletAccounts;
    },
    features: {
      "standard:connect": {
        version: "1.0.0",
        connect: function (input) {
          // A silent connect (page load) only succeeds when the user already agreed.
          var ask = input && input.silent ? reef.getContext().then(function (c) { return c.user; }) : reef.connect();
          return ask.then(function () {
            return { accounts: walletAccounts };
          });
        },
      },
      "standard:disconnect": {
        version: "1.0.0",
        disconnect: function () {
          return Promise.resolve();
        },
      },
      "standard:events": {
        version: "1.0.0",
        on: function (name, fn) {
          if (name !== "change") return function () {};
          walletListeners.push(fn);
          return function () {
            walletListeners = walletListeners.filter(function (f) {
              return f !== fn;
            });
          };
        },
      },
      "sui:signPersonalMessage": {
        version: "1.1.0",
        signPersonalMessage: function (input) {
          return reef.signPersonalMessage({ message: input.message });
        },
      },
      "sui:signTransaction": {
        version: "2.0.0",
        signTransaction: function (input) {
          return reef.signTransaction({ transaction: input.transaction, chain: input.chain });
        },
      },
      "sui:signAndExecuteTransaction": {
        version: "2.0.0",
        signAndExecuteTransaction: function (input) {
          return reef.signAndExecuteTransaction({ transaction: input.transaction, chain: input.chain });
        },
      },
    },
  };

  function registerWallet() {
    var callback = function (api) {
      api.register(standardWallet);
    };
    try {
      window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: callback }));
    } catch (e) {
      /* a browser without CustomEvent: the wallet just isn't listed */
    }
    window.addEventListener("wallet-standard:app-ready", function (ev) {
      callback(ev.detail);
    });
  }

  window.reef = reef;
  // Only a page that a ReeF host answers gets the wallet: outside ReeF it would be a dead entry.
  if (framed) handshake().then(registerWallet, function () {});
})();
