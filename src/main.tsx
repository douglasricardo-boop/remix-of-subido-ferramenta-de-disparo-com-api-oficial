import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
// DS SUBIDO depois do index.css: os tokens do kit vencem os do projeto.
import "./styles/ds/tokens.css";
import "./styles/ds/tailwind3.css";
import "./styles/ds/revenue.css";
import "./styles/ds/subido.css";
import "./styles/ds/auth.css";
import "./styles/ds/projeto.css";

createRoot(document.getElementById("root")!).render(<App />);
