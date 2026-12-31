import "dotenv/config";
import { createApp } from "./app.js";
import { loadEnvironment } from "./config/environment.js";
import { createSupabaseAdminClient } from "./config/supabase.js";
import { logger } from "./utils/logger.js";

const environment = loadEnvironment();
const supabase = createSupabaseAdminClient(environment);
const app = createApp(environment, supabase);

app.listen(environment.PORT, () => {
  logger.info("server_started", {
    port: environment.PORT,
    environment: environment.NODE_ENV,
  });
});
