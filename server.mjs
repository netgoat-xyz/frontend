// Entry point for the standalone panel image.
//
// Next's `output: "standalone"` server cannot be combined with a custom Next
// server, so install the request-boundary guard before importing the generated
// server.js instead.
import { installServerGuard } from "./server-guard.mjs";

installServerGuard();

await import("./server.js");
