import { expect, it } from "vitest";
import { identityFrom, withIdentity, planIdentitySave } from "../src/identity";
import { calcomTimeZone } from "../src/integrations/calcom";
import { renderIdentitySection } from "../src/admin/views/identity-config";
import { layout } from "../src/admin/views/layout";

it("resolves D1 over legacy environment without mutating shared bindings", () => {
  const env: any = { BUSINESS_NAME: "Legacy", BOT_NAME: "Old", CALCOM_TIMEZONE: "Europe/Madrid" };
  const identity = identityFrom({ business_name: "Senses", bot_name: "SENSES", business_timezone: "America/Lima" }, env);
  expect(identity).toEqual({ businessName: "Senses", botName: "SENSES", timeZone: "America/Lima" });
  const effective = withIdentity(env, identity);
  expect(effective.BUSINESS_TIMEZONE).toBe("America/Lima");
  expect(env.BUSINESS_NAME).toBe("Legacy");
  expect(calcomTimeZone(effective)).toBe("Europe/Madrid");
  expect(calcomTimeZone({ ...effective, CALCOM_TIMEZONE: undefined })).toBe("America/Lima");
});

it("uses neutral defaults instead of examples when unconfigured", () => {
  expect(identityFrom({}, {} as any)).toEqual({ businessName: "Negocio sin configurar", botName: "Asistente", timeZone: "UTC" });
  expect(identityFrom({}, { BUSINESS_NAME: "Legacy", BOT_NAME: "Old", CALCOM_TIMEZONE: "Europe/Madrid" } as any).timeZone).toBe("Europe/Madrid");
});

it("rejects missing names, control characters and invalid zones before writes", () => {
  const form = new FormData();
  form.set("business_name", "Senses"); form.set("bot_name", "SENSES"); form.set("business_timezone", "America/Lima");
  expect(planIdentitySave(form)).toEqual({ business_name: "Senses", bot_name: "SENSES", business_timezone: "America/Lima" });
  form.set("business_timezone", "Peru"); expect(() => planIdentitySave(form)).toThrow();
  form.set("business_timezone", "America/Lima"); form.set("bot_name", ""); expect(() => planIdentitySave(form)).toThrow();
  form.set("bot_name", "SENSES\nBad"); expect(() => planIdentitySave(form)).toThrow();
});

it("escapes identity in the form and shell, with no fixed Eraldo branding", () => {
  const env: any = { BUSINESS_NAME: '<script>name</script>', BOT_NAME: '" onclick="bad', BUSINESS_TIMEZONE: "America/Lima" };
  const form = renderIdentitySection(env, {});
  expect(form).toContain('&lt;script&gt;name&lt;/script&gt;');
  expect(() => new Function(form.match(/<script>([\s\S]*?)<\/script>/)![1])).not.toThrow();
  const html = layout({ title: "Config", activeTab: "config", body: form, env });
  expect(html).not.toContain("Eraldo"); expect(html).not.toContain('<script>name</script>');
});
