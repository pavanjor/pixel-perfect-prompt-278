import { createFileRoute } from "@tanstack/react-router";
import { OvertimeTracker } from "@/components/overtime-tracker";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Minhas Horas Extras · Registro e resumo mensal" },
      { name: "description", content: "Registre chegada e saída, calcule horas extras a 50% e 100% e acompanhe o valor estimado do mês." },
      { property: "og:title", content: "Minhas Horas Extras · Registro e resumo mensal" },
      { property: "og:description", content: "Seus dias trabalhados e horas extras organizados, com cálculo de adicionais e resumo mensal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OvertimeTracker,
});
