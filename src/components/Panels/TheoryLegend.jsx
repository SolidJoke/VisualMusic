import React, { useId, useState } from 'react';
import { useAppContext } from '../../context/AppContext';

const TheoryLegend = () => {
  const { txt, state, dispatch } = useAppContext();
  const [whyOpen, setWhyOpen] = useState(false); // VMU-136: the folded explanation
  const whyId = useId();
  
  if (!state.showLegend) return (
    <div className="legend-container panel panel--collapsed" style={{ width: "100%", marginBottom: "20px" }}>
      <button type="button" className="panel__header legend-toggle" aria-expanded={false} onClick={() => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showLegend', value: true } })}>
        <span className="panel__title">{txt.legend || "📖 Légende"}</span>
        <span className="panel__toggle" aria-hidden="true">▼</span>
      </button>
    </div>
  );

  return (
    <div className="legend-container panel" style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", marginBottom: "20px" }}>
      <button type="button" className="panel__header legend-toggle" aria-expanded={true} onClick={() => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showLegend', value: false } })}>
        <span className="panel__title">{txt.legend || "📖 Légende"}</span>
        <span className="panel__toggle" aria-hidden="true">▲</span>
      </button>
      <div className="panel__content" style={{ width: "100%" }}>

      <div
        className="theory-legend-panel module-body"
        style={{
          marginTop: "15px",
          padding: "20px",
          background: "var(--surface-1)",
          backdropFilter: "blur(10px)",
          borderRadius: "12px",
          border: "1px solid var(--border-subtle)",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "20px",
          textAlign: "left",
          width: "100%",
          maxWidth: "800px",
          // 20px padding and a 1px border on a 100%-wide panel: in content-box
          // the legend opened 42px wider than the screen on a phone (measured).
          boxSizing: "border-box"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-root)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--text-primary)" }}>{txt.rootLegend || "Fondamentale (1)"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-third)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--text-primary)" }}>{txt.thirdLegend || "Tierce (3)"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-fifth)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--text-primary)" }}>{txt.fifthLegend || "Quinte (5)"}</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-scale)", border: "2px solid var(--role-scale-edge)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--text-secondary)" }}>{txt.scaleLegend || "Note de la Gamme"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-target)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--role-target)" }}>{txt.targetLegend || "Note Magique (Target)"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="legend-dot legend-dot--extension" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "var(--role-extension)" }}></div>
            <span style={{ fontWeight: "bold", color: "var(--text-primary)" }}>{txt.extensionLegend || "Extension (7, 9…)"}</span>
          </div>
        </div>

        <div style={{ gridColumn: "1 / -1", paddingTop: "12px", borderTop: "1px solid var(--border-subtle)", fontSize: "12px", color: "var(--text-dim)", fontStyle: "italic", opacity: 0.8 }}>
          {txt.numbersExplanation1} {txt.numbersExplanation2}
        </div>

        <div className="legend-why" style={{ gridColumn: "1 / -1" }}>
          <button type="button" className="legend-why__toggle" aria-expanded={whyOpen} aria-controls={whyOpen ? whyId : undefined} onClick={() => setWhyOpen((o) => !o)}>
            <span aria-hidden="true">{whyOpen ? "▾" : "▸"}</span> {txt.instrumentsWhyTitle}
          </button>
          {whyOpen && (
            <div id={whyId} className="legend-why__body">
              {(txt.instrumentsWhyBody || []).map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};

export default TheoryLegend;
