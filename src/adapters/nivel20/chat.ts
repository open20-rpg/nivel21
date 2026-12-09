/*
 * Nivel20 adapter — chat. Messages go out with the page's own
 * window.sendChatMessage(text, options) (not wrapped: only called), the same
 * the chat box uses.
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet, page } from "../../sdk/implementation.ts";
import { tracer } from "../../sdk/trace.ts";
import { sendOptionsOf } from "./formats.ts";
import { nivel20 } from "./globals.ts";

export const chat: VttAdapter["chat"] = {
  send: page(
    ["window.sendChatMessage(texto, { visibility, sender_info, icon, parent_icon }); sin visibilidad, la elegida en el chat"],
    async (text, options) => {
      // To some players only ("/w"): not yet.
      if (options.to?.length) throw new Error("chat.send: los destinatarios todavía no están implementados");
      const send = nivel20().sendChatMessage;
      if (!send) throw new Error("Nivel20 no tiene sendChatMessage");
      const native = sendOptionsOf(options);
      send(text, native);
      tracer.vtt("sendChatMessage", [text, native], null);
    },
  ),
  sendData: notYet("chat.sendData"),
  speakAs: notYet("chat.speakAs"),
  history: notYet("chat.history"),
  onMessage: notYet("chat.onMessage"),
  onRendered: notYet("chat.onRendered"),
  setIntercept: notYet("chat.setIntercept"),
  setBeforeSend: notYet("chat.setBeforeSend"),
  setDecorator: notYet("chat.setDecorator"),
  commands: {
    register: notYet("chat.commands.register"),
    setSuggestions: notYet("chat.commands.setSuggestions"),
  },
};
