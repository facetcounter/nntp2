import { markPlans, mount } from "./common.tsx";
import { Contexts } from "./Contexts.tsx";
import { drawSigns } from "./Signs.tsx";

mount("contexts", <Contexts />);
markPlans();
drawSigns();
