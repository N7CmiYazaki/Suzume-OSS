import { Button, Input } from "@fluentui/react-components";
import { useState } from "react";
import { FluentNavIcon } from "../components/FluentIcon";
import type { ConsoleScreen } from "../App";
import { Field } from "../components/ui";
import { useStore } from "../store";
import { uid } from "../util";

interface Task {
  id: string;
  title: string;
  complete: boolean;
}

function Planner() {
  const { auth } = useStore();
  return auth ? <TaskList key={auth.email} email={auth.email} /> : null;
}

function TaskList({ email }: { email: string }) {
  const storageKey = `suzume.example.planner.${email}`;
  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) ?? "[]") as Task[];
    } catch {
      return [];
    }
  });
  const [title, setTitle] = useState("");
  const { flash } = useStore();

  function save(next: Task[]) {
    setTasks(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      flash("warning", "タブにタスクを保存できませんでした。");
    }
  }

  return (
    <section className="screen">
      <div className="page-head">
        <div>
          <h1>Planner サンプル</h1>
          <p className="page-desc">タスクはこのタブのセッションに保存されます。</p>
        </div>
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        const name = title.trim();
        if (!name) return;
        save([...tasks, { id: uid("task"), title: name, complete: false }]);
        setTitle("");
      }}>
        <Field label="タスク名">
          <Input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} required />
        </Field>
        <Button appearance="primary" type="submit" className="btn primary" disabled={!title.trim()}>タスクを追加</Button>
      </form>
      {tasks.length === 0 ? <p>タスクはまだありません。</p> : (
        <div className="collection">
          <table className="data-table">
            <thead><tr><th scope="col">タスク</th><th scope="col">状態</th></tr></thead>
            <tbody>{tasks.map((task) => (
              <tr key={task.id}>
                <td>{task.title}</td>
                <td>
                  <label>
                    <input type="checkbox" checked={task.complete} aria-label={`${task.title} を完了`}
                      onChange={(event) => save(tasks.map((item) =>
                        item.id === task.id ? { ...item, complete: event.target.checked } : item))} />
                    完了
                  </label>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export const plannerScreen: ConsoleScreen = {
  id: "planner",
  label: "Planner サンプル",
  icon: <FluentNavIcon name="clipboardList" />,
  selectedIcon: <FluentNavIcon name="clipboardList" selected />,
  Component: Planner,
  isVisible: (auth) => auth.mode === "demo",
};
