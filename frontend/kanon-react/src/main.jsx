import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App.jsx";
import "./css/base.css";
import "./css/header.css";
import "./css/home.css";
import "./css/duel.css";
import "./css/leaders.css";
import "./css/profile.css";

createRoot(document.getElementById("root")).render(
  <HashRouter>
    <App />
  </HashRouter>
);
