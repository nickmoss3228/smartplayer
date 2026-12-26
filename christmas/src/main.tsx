import "@fontsource/manrope/cyrillic-600.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/cyrillic-800.css";
import "@fontsource/manrope/latin-800.css";
import { createRoot } from "react-dom/client";
import ChristmasGame from "./ChristmasGame";

document.body.style.margin = "0";
createRoot(document.getElementById("root")!).render(<ChristmasGame />);
