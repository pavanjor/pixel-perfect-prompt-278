import { Button } from "@/components/ui/button";
import body from "@/assets/clock-body.png.asset.json";
import bells from "@/assets/clock-bells.png.asset.json";
import arms from "@/assets/clock-arms.png.asset.json";

export type MascotMood = "idle" | "saved" | "thinking";
export function ClockMascot({ mood = "idle", small = false, plant = false, onClick }: { mood?: MascotMood; small?: boolean; plant?: boolean; onClick?: () => void }) {
  return <div className={`mascot-companion ${small ? "small" : ""}`}>
    <div className={`mascot-scene mood-${mood}`}>
      {mood === "saved" && <span className="mascot-bubble" role="status">Boa! Dia salvo! 🎉</span>}
      <Button variant="ghost" className="mascot-button" aria-label="Seu companheiro relógio" title="Olá!" onClick={onClick}>
        <span className="mascot-float">
          <span className="mascot-jump">
            <img className="mascot-layer mascot-body" src={body.url} alt="Despertador feliz com tênis laranja" />
            <img className="mascot-layer mascot-arms" src={arms.url} alt="" />
            <img className="mascot-layer mascot-bells" src={bells.url} alt="" />
            <svg className="mascot-face" viewBox="0 0 768 768" aria-hidden="true">
              <g className="mascot-eyes"><circle cx="330" cy="317" r="23" /><circle cx="438" cy="317" r="23" /><g className="eye-glints"><circle cx="323" cy="309" r="8" /><circle cx="445" cy="308" r="8" /><path d="M340 306l3 8 8 3-8 3-3 9-3-9-8-3 8-3zM439 309l3 8 8 3-8 3-3 9-3-9-8-3 8-3z" /></g></g>
              <g className="mascot-hour"><path d="M384 404L280 337" /></g><g className="mascot-minute"><path d="M384 404L504 332" /></g><circle cx="384" cy="404" r="15" />
              <g className="thinking-brow"><path d="M305 280l45-9M416 277l42 9" /></g>
            </svg>
          </span>
        </span>
      </Button>
    </div>
    {plant && <div className="foliage-pot" aria-label="Vaso de folhagem"><span className="plant-stem" /><span className="plant-leaf leaf-one" /><span className="plant-leaf leaf-two" /><span className="plant-leaf leaf-three" /><span className="plant-leaf leaf-four" /><span className="plant-pot" /></div>}
  </div>;
}