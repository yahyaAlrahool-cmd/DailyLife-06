import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, RotateCcw } from "lucide-react";
import type { GrammarRule } from "@/lib/simple/schemas";
import { loadGrammarRules } from "@/lib/simple/data";
import { getGrammarStageNode } from "@/lib/simple/grammar-path";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { StageStep6Grammar } from "@/components/simple/stage/StageStep6Grammar";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";

export function GrammarStagePage({ stageId }: { stageId: string }) {
  const navigate = useNavigate();
  const { settings, grammar, updateGrammar } = useSimpleStore();
  const lang = settings.uiLang;
  const [rules, setRules] = useState<GrammarRule[]>([]);
  const [resetSeed, setResetSeed] = useState(0);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const numericId = Math.max(1, Math.min(116, Number.parseInt(stageId, 10) || 1));
  const node = getGrammarStageNode(numericId);

  useEffect(() => {
    let active = true;
    void loadGrammarRules().then((list) => {
      if (active) setRules(list);
    });
    return () => {
      active = false;
      audioManager.stop();
    };
  }, []);

  return (
    <div className="dh-fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/grammar/path"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#a8a2a3] hover:text-[#f4f1f0]"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Grammar path (116 stages)</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#2b2728] bg-[#1b1819] px-3.5 py-1 text-xs font-bold text-[#2fd37a]">
            Stage {node.stageId} of 116 · {node.label}
          </span>
          <button
            type="button"
            dir={lang === "ar" ? "rtl" : "ltr"}
            onClick={() => setConfirmRestartOpen(true)}
            className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>{pickUi(UI_STRINGS.session.restart, lang)}</span>
          </button>
        </div>
      </div>

      {rules.length === 0 ? (
        <div className="dh-simple-card p-6 text-xs text-[#a8a2a3]">
          Loading grammar stage {node.stageId}...
        </div>
      ) : (
        <StageStep6Grammar
          key={`grammar-stage-${node.stageId}-${resetSeed}`}
          grammarStageId={node.stageId}
          grammarRules={rules}
          grammarState={grammar}
          onSaveGrammarProgress={updateGrammar}
          onRecordCounts={() => {}}
          onCompleteStep={() => {
            audioManager.stop();
            if (node.stageId < 116) {
              void navigate({
                to: "/grammar/stage/$id",
                params: { id: String(node.stageId + 1) },
              });
            } else {
              void navigate({ to: "/grammar/path" });
            }
          }}
        />
      )}

      <SimpleConfirmDialog
        open={confirmRestartOpen}
        title={pickUi(UI_STRINGS.session.restartConfirmTitle, lang)}
        description={pickUi(UI_STRINGS.session.restartSimpleConfirmBody, lang)}
        dir={lang === "ar" ? "rtl" : "ltr"}
        onClose={() => setConfirmRestartOpen(false)}
        actions={[
          {
            label: pickUi(UI_STRINGS.settings.cancel, lang),
            onClick: () => setConfirmRestartOpen(false),
            variant: "surface",
          },
          {
            label: pickUi(UI_STRINGS.session.yesRestart, lang),
            onClick: () => {
              audioManager.stop();
              setConfirmRestartOpen(false);
              setResetSeed((n) => n + 1);
            },
            variant: "danger",
          },
        ]}
      />
    </div>
  );
}
