// A tiny fake Overpass server for testing the pipeline offline. Not used in normal operation.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const FIX = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));
const pos = (e) => (e.lat != null ? [e.lat, e.lon] : [e.center.lat, e.center.lon]);

function matchStatement(st, tags) {
  const conds = [...st.matchAll(/\["([^"]+)"(?:(=|~)"([^"]*)")?\]/g)];
  if (!conds.length) return false;
  return conds.every(([, k, op, v]) => (!op ? k in tags : op === "=" ? tags[k] === v : tags[k] !== undefined && new RegExp(v).test(tags[k])));
}

export function startMock({ port = 18080, failFirst = 0, boundary = true } = {}) {
  const stats = { requests: 0, failures: 0, byJob: new Map() };
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      stats.requests++;
      const q = decodeURIComponent((body.match(/data=([^&]*)/) || [])[1] || "").replace(/\+/g, " ");
      const key = q.slice(0, 400);
      const n = (stats.byJob.get(key) || 0) + 1; stats.byJob.set(key, n);
      if (n <= failFirst) {
        stats.failures++;
        if (n % 2) { res.writeHead(502, { "Content-Type": "text/html" }); res.end("<html>502 Gateway Timeout: server at capacity</html>"); }
        else { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ elements: [], remark: "runtime error: Query timed out in \"query\" at line 3" })); }
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      if (q.includes("is_in(")) {
        const els = [{ type: "relation", id: 999, bounds: { minlat: 17.9, minlon: 78.3, maxlat: 18.9, maxlon: 79.3 }, tags: { boundary: "administrative", admin_level: "5", name: "Rajanna Sircilla" } }];
        if (boundary) els.push({ type: "relation", id: 12345, bounds: { minlat: 18.37, minlon: 78.79, maxlat: 18.41, maxlon: 78.83 }, tags: { boundary: "administrative", admin_level: "8", name: "Sircilla" } });
        res.end(JSON.stringify({ elements: els })); return;
      }
      let inScope = () => true;
      const bb = q.match(/\((-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+),(-?\d+\.\d+)\)/);
      if (bb) { const [s, w, nn, e] = bb.slice(1).map(Number); inScope = ([la, lo]) => la >= s && la < nn && lo >= w && lo < e; }
      else if (q.includes("area(id:")) inScope = ([la, lo]) => la > 18.37 && la < 18.41 && lo > 78.79 && lo < 78.83;
      const inner = q.slice(q.indexOf("(") + 0).match(/\((?:nwr|node|way)[\s\S]*\);out/);
      const stmts = (inner ? inner[0] : q).split(";").filter((s) => /^\(?(nwr|node|way)\[/.test(s.trim()));
      const out = FIX.filter((e) => inScope(pos(e)) && stmts.some((s) => matchStatement(s, e.tags)));
      res.end(JSON.stringify({ elements: out }));
    });
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r({ server, stats, url: `http://127.0.0.1:${port}` })));
}
