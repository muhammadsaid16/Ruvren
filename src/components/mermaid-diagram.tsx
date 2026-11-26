"use client";

import { useEffect, useState, useId } from "react";

export function MermaidDiagram({ chart }: { chart: string }) {
  const [svg, setSvg] = useState<string>("");
  const [hasError, setHasError] = useState(false);
  const rawId = useId();
  const diagramId = "mermaid-" + rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    let isMounted = true;
    async function renderMermaid() {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          securityLevel: "strict",
          htmlLabels: false,
          fontFamily: "inherit",
        });
        const cleanChart = chart.trim();
        const { svg: renderedSvg } = await mermaid.render(diagramId, cleanChart);
        if (isMounted) {
          setSvg(renderedSvg);
          setHasError(false);
        }
      } catch (err) {
        console.warn("Mermaid render error:", err);
        if (isMounted) setHasError(true);
      }
    }
    renderMermaid();
    return () => {
      isMounted = false;
    };
  }, [chart, diagramId]);

  if (hasError || !svg) {
    if (hasError) {
      return (
        <pre className="md-pre text-xs text-muted-fg overflow-x-auto">
          <code>{chart}</code>
        </pre>
      );
    }
    return (
      <div className="my-2 flex items-center justify-center rounded-xl border border-border/60 bg-bg/40 py-4 text-xs text-muted-fg animate-pulse">
        <span>جاري معالجة الرسم التوضيحي...</span>
      </div>
    );
  }

  return (
    <div
      className="my-3 overflow-x-auto rounded-xl border border-border bg-bg/60 p-3 shadow-2xs flex justify-center [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
