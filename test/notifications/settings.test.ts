import { expect,it } from "vitest";
import { planNoticeSave,noticeConfig } from "../../src/notifications/settings";
import { renderNotifications } from "../../src/admin/views/notifications";
it("validates non-secret settings and defaults to commercial scope and continuing responses",()=>{
  const form=new FormData();
  for(const [key,value] of Object.entries({notice_email_enabled:"1",notice_email_to:"owner@example.com",notice_email_from:"notices@example.com",notice_telegram_chat:"",notice_scope:"commercial",commercial_pause_minutes:"0"}))form.set(key,value);
  expect(planNoticeSave(form)).toMatchObject({notice_email_to:"owner@example.com",commercial_pause_minutes:"0",notice_telegram_enabled:"0"});
  form.set("notice_email_from","bad\naddress@example.com");expect(()=>planNoticeSave(form)).toThrow();
  expect(noticeConfig({} as any,{})).toMatchObject({scope:"commercial",pauseMinutes:0});
});
it("never renders secret values, escapes history and explains the test sender",()=>{
  const env:any={BUSINESS_NAME:"Senses",BOT_NAME:"SENSES",BOT_TIER:"pro",RESEND_API_KEY:"SECRET-DO-NOT-RENDER",TELEGRAM_BOT_TOKEN:"TELEGRAM-SECRET"};
  const html=renderNotifications(env,noticeConfig(env,{}),[{event_id:"event",kind:"commercial",channel:"email",status:"failed",error:'<img src=x onerror="bad">',updated_at:Date.now(),conversation_id:null}]);
  expect(html).not.toContain("SECRET-DO-NOT-RENDER");expect(html).not.toContain("TELEGRAM-SECRET");
  expect(html).not.toContain('<img src=x onerror="bad">');
  expect(html).toContain("onboarding@resend.dev");expect(html).toContain("solo sirve para pruebas");
});
