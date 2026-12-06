import { useEffect, useReducer, type ReactElement } from "react";
import PaneTree from "@/components/PaneTree";
import TabBar from "@/components/TabBar";
import { createLayoutState, layoutReducer, shortcutAction } from "@/layout";

/**
 * アプリケーションのルートコンポーネント.
 *
 * タブの一覧と, タブごとに分割した端末を表示する. 見えていないタブの端末も, 消さずに残す.
 * キーの割り当ては {@link shortcutAction} を参照.
 *
 * @returns 画面全体.
 */
export default function App(): ReactElement {
  const [state, dispatch] = useReducer(
    layoutReducer,
    undefined,
    createLayoutState,
  );

  useEffect(() => {
    // 端末 (xterm.js) より先に受け取り, 割り当てたキーは端末へ渡さない.
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = shortcutAction(event);
      if (action) {
        event.preventDefault();
        event.stopPropagation();
        dispatch(action);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <main className="app">
      <TabBar
        tabIds={state.tabs.map((tab) => tab.id)}
        activeId={state.activeTabId}
        onSelect={(tabId) => dispatch({ type: "selectTab", tabId })}
        onClose={(tabId) => dispatch({ type: "closeTab", tabId })}
        onNew={() => dispatch({ type: "newTab" })}
        onMove={(tabId, toIndex) =>
          dispatch({ type: "moveTab", tabId, toIndex })
        }
      />
      <div className="tab-panels">
        {state.tabs.map((tab) => (
          <div
            key={tab.id}
            className={
              tab.id === state.activeTabId
                ? "tab-panel tab-panel-active"
                : "tab-panel"
            }
          >
            <PaneTree
              node={tab.root}
              activePane={tab.id === state.activeTabId ? tab.activePane : null}
              onFocus={(paneId) => dispatch({ type: "selectPane", paneId })}
              onExit={(paneId) => dispatch({ type: "closePane", paneId })}
              onResize={(path, ratio) =>
                dispatch({ type: "resize", tabId: tab.id, path, ratio })
              }
            />
          </div>
        ))}
      </div>
    </main>
  );
}
