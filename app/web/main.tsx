import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createClient } from "./client.ts";
import { checkQuietly } from "./queries.ts";
import "./style.css";
import "./themes/themes.css";

const client = createClient();
const page = createRoot(document.getElementById("root")!);
// At once, so that the theme is on before the browser first paints with the styles above.
flushSync(() =>
  page.render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  ),
);
// Here and not in a component, which strict mode would have do it twice.
void checkQuietly(client);
