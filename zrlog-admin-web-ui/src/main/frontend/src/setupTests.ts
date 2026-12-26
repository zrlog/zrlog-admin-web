// CRA's jsdom does not expose the Web API React Router uses at module initialization.
if (typeof globalThis.TextEncoder === "undefined") {
    globalThis.TextEncoder = require("util").TextEncoder;
}
