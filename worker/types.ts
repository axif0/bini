export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT?: string;
  SITE_ORIGIN?: string;
  ADMIN_PASSWORD_HASH?: string;
  JWT_SECRET?: string;
  IP_HASH_SALT?: string;
  META_CAPI_TOKEN?: string;
  META_PIXEL_ID?: string;
  META_TEST_EVENT_CODE?: string;
  STEADFAST_API_KEY?: string;
  STEADFAST_SECRET?: string;
  STEADFAST_WEBHOOK_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  SEND_EMAIL?: SendEmail;
  ORDER_ALERT_EMAIL?: string;
}

