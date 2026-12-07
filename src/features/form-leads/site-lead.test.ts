import { describe, expect, it } from "vitest";
import { mapSheetFields } from "./mapping";
import { allowedOrigin, checkSiteLead, isValidBrMobile } from "./site-lead";

const now = new Date("2026-10-21T12:00:00.000Z");

// O corpo exato que o quiz do site manda (integrallys-estética-avançada/src/lib/lead.ts).
const quiz = {
  source: "site_quiz",
  protocolo: "emagrecimento-integrado",
  "Nome completo": "Maria Teste",
  WhatsApp: "(27) 99988-7766",
  "Nome do formulário": "Site — quiz de avaliação",
  "Protocolo de interesse": "emagrecimento-integrado",
  Qualificação: "quente",
  "O que mais incomoda": "Gordura localizada, Peso",
  Regiões: "Barriga",
  Cidade: "Vila Velha",
  "Vem toda semana": "Mora na área",
  "Investimento por mês": "R$ 150 a R$ 300",
  "Quando quer começar": "Este mês",
  submitted_at: "2020-01-01T00:00:00.000Z",
};

describe("checkSiteLead", () => {
  it("aceita o quiz inteiro e carimba a hora do servidor", () => {
    const r = checkSiteLead(quiz, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body.Cidade).toBe("Vila Velha");
    expect(r.body.Qualificação).toBe("quente");
    expect(r.body.submitted_at).toBe(now.toISOString());
  });

  // O corpo exato do quiz do rosto (src/quiz/RostoQuiz.tsx): sem orçamento, com três respostas próprias.
  it("aceita o quiz do rosto com as respostas dele", () => {
    const r = checkSiteLead(
      {
        source: "site_quiz",
        protocolo: "rejuvenescimento-facial",
        "Nome completo": "Maria Teste",
        WhatsApp: "(27) 99988-7766",
        "Nome do formulário": "Site — quiz de rosto",
        "Protocolo de interesse": "rejuvenescimento-facial",
        Qualificação: "fria qualificada",
        Tratamento: "Toxina botulínica",
        "O que mais incomoda": "Linhas da testa, Ao redor dos olhos",
        "Já fez toxina": "Nunca fiz",
        Cidade: "Serra",
        "Consegue vir à clínica": "Sim, consigo",
        "Quando quer começar": "Só estou pesquisando",
      },
      now
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body.Tratamento).toBe("Toxina botulínica");
    expect(r.body["Já fez toxina"]).toBe("Nunca fiz");
    expect(r.body["Consegue vir à clínica"]).toBe("Sim, consigo");
  });

  // De qual anúncio veio: tem que chegar em `raw` sem ser lido como campanha ou id do Meta,
  // senão o `utm_id` viraria external_id e mexeria na deduplicação.
  it("guarda de qual anúncio a lead veio, só em raw", () => {
    const ad = {
      utm_source: "fb",
      utm_medium: "paid",
      utm_campaign: "52592595649455",
      utm_term: "52596030993855",
      utm_content: "52596030993999",
      utm_id: "52592595649455",
      fbclid: "IwAR0abc",
      fbc: "fb.1.1761000000000.IwAR0abc",
      fbp: "fb.1.1761000000000.123456789",
    };
    const r = checkSiteLead({ ...quiz, ...ad }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body).toMatchObject(ad);
    const lead = mapSheetFields(r.body);
    expect(lead.raw).toMatchObject(ad);
    expect(lead.campaign).toBeNull();
    expect(lead.external_id).toBeNull();
  });

  // Esta marca decide quem dispara o Lead quando escreve no WhatsApp (features/quiz-confirm).
  it("guarda que a lead confirma pelo WhatsApp, e não deixa o site forjar o navegador", () => {
    const r = checkSiteLead({ ...quiz, Confirmação: "whatsapp", user_agent: "forjado" }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(mapSheetFields(r.body).raw["Confirmação"]).toBe("whatsapp");
    expect(r.body).not.toHaveProperty("user_agent");
  });

  it("aceita o formulário de contato do site", () => {
    const r = checkSiteLead({ source: "site_form", "Nome completo": "Ana", WhatsApp: "27999887766", Mensagem: "Oi" }, now);
    expect(r.ok).toBe(true);
  });

  // Sem isso, qualquer um poderia criar uma "lead do Meta" pela porta pública.
  it("recusa origem que não é do site", () => {
    expect(checkSiteLead({ ...quiz, source: "meta_instant_form" }, now)).toEqual({ ok: false, error: "Origem inválida" });
    expect(checkSiteLead({ ...quiz, source: undefined }, now).ok).toBe(false);
  });

  it("recusa sem nome ou com telefone que ninguém consegue chamar", () => {
    expect(checkSiteLead({ ...quiz, "Nome completo": " " }, now).ok).toBe(false);
    expect(checkSiteLead({ ...quiz, WhatsApp: "123" }, now).ok).toBe(false);
    expect(checkSiteLead({ ...quiz, WhatsApp: "5527999887766123" }, now).ok).toBe(false);
  });

  // Campos que mudariam a linha (id do Meta para deduplicar, `fields`, segredo) não passam.
  it("descarta tudo o que não é rótulo do site", () => {
    const r = checkSiteLead({ ...quiz, id: "l_123", lead_id: "l_123", fields: { a: 1 }, secret: "x", extra: "y" }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.body)).not.toEqual(expect.arrayContaining(["id"]));
    expect(r.body).not.toHaveProperty("lead_id");
    expect(r.body).not.toHaveProperty("fields");
    expect(r.body).not.toHaveProperty("secret");
    expect(r.body).not.toHaveProperty("extra");
  });

  it("corta textos gigantes", () => {
    const r = checkSiteLead({ ...quiz, Mensagem: "a".repeat(5000) }, now);
    expect(r.ok && r.body.Mensagem.length).toBe(1000);
  });

  it("recusa corpo que não é objeto", () => {
    expect(checkSiteLead(null, now).ok).toBe(false);
    expect(checkSiteLead([quiz], now).ok).toBe(false);
  });
});

describe("isValidBrMobile", () => {
  it("aceita celular com e sem o 55", () => {
    expect(isValidBrMobile("(27) 99988-7766")).toBe(true);
    expect(isValidBrMobile("5527999887766")).toBe(true);
    expect(isValidBrMobile("+55 28 99967-6542")).toBe(true);
  });

  it("recusa fixo, DDD que não existe e número inventado", () => {
    expect(isValidBrMobile("(27) 3333-4444")).toBe(false); // fixo, sem o 9
    expect(isValidBrMobile("(27) 89988-7766")).toBe(false); // sem o 9 na frente
    expect(isValidBrMobile("(20) 99988-7766")).toBe(false); // DDD 20 não existe
    expect(isValidBrMobile("(00) 99988-7766")).toBe(false);
    expect(isValidBrMobile("(27) 99999-9999")).toBe(false);
    expect(isValidBrMobile("(27) 91111-1111")).toBe(false);
    expect(isValidBrMobile("(27) 91234-5678")).toBe(false);
    expect(isValidBrMobile("5527999887766123")).toBe(false);
  });
});

describe("allowedOrigin", () => {
  it("só o site no ar, com e sem www", () => {
    expect(allowedOrigin("https://integrallysestetica.com.br", "")).toBe("https://integrallysestetica.com.br");
    expect(allowedOrigin("https://www.integrallysestetica.com.br", "")).toBe("https://www.integrallysestetica.com.br");
    expect(allowedOrigin("https://evil.example", "")).toBeNull();
    expect(allowedOrigin(null, "")).toBeNull();
  });

  it("origens extras vêm do ambiente (dev local)", () => {
    expect(allowedOrigin("http://localhost:3005", "http://localhost:3005, http://localhost:3000")).toBe("http://localhost:3005");
  });
});
