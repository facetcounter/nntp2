import { mount } from "./common.tsx";
import { Flows } from "./Flows.tsx";
import { drawSigns } from "./Signs.tsx";

mount("flows", <Flows />);
drawSigns();
