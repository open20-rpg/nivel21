// The extension's popup: only its version (the rest is static).
document.getElementById("version").textContent = `Nivel21 v${chrome.runtime.getManifest().version}`;
