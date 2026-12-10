// Reloads the extension in the browser that exposes CDP on :9333 (CDP_PORT) and then the Nivel20 tabs, without restarting the browser.
const port = process.env.CDP_PORT || 9333;
const base = `http://127.0.0.1:${port}`;

/** One CDP command on a target's websocket. */
function send(url, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== 1) return;
      ws.close();
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    };
    ws.onerror = () => reject(new Error(`no se pudo conectar a ${url}`));
  });
}

// A board first: Nivel21 only runs there.
const tabs = (await (await fetch(`${base}/json/list`)).json())
  .filter((t) => t.type === "page" && t.url.startsWith("https://nivel20.com/"))
  .sort((a, b) => Number(b.url.includes("/tabletop/")) - Number(a.url.includes("/tabletop/")));
if (!tabs.length) throw new Error("no hay ninguna pestaña de Nivel20 abierta");
const { result } = await send(tabs[0].webSocketDebuggerUrl, "Runtime.evaluate", {
  expression: "window.O20?.extensionUrl ?? null",
  returnByValue: true,
});
if (!result.value) throw new Error("Nivel21 no está cargada en la pestaña");
const browser = (await (await fetch(`${base}/json/version`)).json()).webSocketDebuggerUrl;
await send(browser, "Target.createTarget", { url: `${result.value}reload.html`, background: true });
await new Promise((resolve) => setTimeout(resolve, 1000));
for (const tab of tabs) await send(tab.webSocketDebuggerUrl, "Page.reload");
console.log(`extensión recargada (${tabs.length} pestaña${tabs.length > 1 ? "s" : ""})`);
