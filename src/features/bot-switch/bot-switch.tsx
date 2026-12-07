"use client";

import { setBotEnabled, setQuizFirstMessage } from "./actions";
import { SwitchCard } from "./switch-card";

/**
 * One switch for the whole bot. Turning it OFF asks first — it silences every
 * conversation at once — while turning it back ON is immediate.
 */
export function BotSwitch({ enabled }: { enabled: boolean }) {
  return (
    <SwitchCard
      enabled={enabled}
      save={setBotEnabled}
      on={{ title: "Bot ligado", detail: "Respondendo as leads do formulário e de quem chama pelo anúncio de WhatsApp." }}
      off={{ title: "Bot desligado", detail: "O bot não conversa com ninguém. As confirmações de consulta e a primeira mensagem do quiz não dependem deste botão." }}
      confirmOff="Desligar o bot? Ele para de responder todo mundo até você ligar de novo. As confirmações de consulta e a primeira mensagem do quiz continuam saindo."
    />
  );
}

/** The bot's first message to everyone who answers the site quiz. Turning it ON asks first. */
export function QuizFirstMessageSwitch({ enabled }: { enabled: boolean }) {
  return (
    <SwitchCard
      enabled={enabled}
      save={setQuizFirstMessage}
      on={{ title: "Primeira mensagem do quiz ligada", detail: "Cada lead nova do quiz recebe uma mensagem do bot, a qualquer hora. Depois dela, quem conversa é a equipe." }}
      off={{ title: "Primeira mensagem do quiz desligada", detail: "As leads do quiz não recebem mensagem do bot." }}
      confirmOn="Ligar a primeira mensagem do quiz? A partir de agora, cada lead nova recebe uma mensagem no WhatsApp, a qualquer hora. As leads antigas não recebem nada."
    />
  );
}
