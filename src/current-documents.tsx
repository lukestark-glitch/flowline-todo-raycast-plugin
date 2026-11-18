// „Aktuelle Dokumente öffnen“: Dokumente des To-dos, das in Flowline gerade läuft (aktuelles
// To-do der Session, sonst das mit laufendem Timer). Enter öffnet die PDF im Standardprogramm,
// ⌘K zusätzlich Markdown, Finder und Pfad. Eine bestimmte Seite öffnet `open` nicht, sie steht
// nur daneben.

import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  open,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { existsSync } from "node:fs";

import { getCurrentDocuments } from "./api";
import { fileProblem } from "./lib/core";
import { useTokenCheck } from "./token-check";

async function openFile(path: string | null, kind: "PDF" | "Markdown", inFinder = false) {
  const problem = fileProblem(path, kind, existsSync);
  if (problem || !path) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Lässt sich nicht öffnen",
      message: problem ?? undefined,
    });
    return;
  }
  await (inFinder ? showInFinder(path) : open(path));
}

export default function Command() {
  const token = useTokenCheck();
  const { data, isLoading } = useCachedPromise(getCurrentDocuments, [], { execute: token.ready });
  const documents = data?.documents ?? [];

  return (
    <List
      isLoading={token.checking || isLoading}
      navigationTitle={data?.title ?? "Aktuelle Dokumente"}
      searchBarPlaceholder="Dokumente durchsuchen"
    >
      {data?.message ? (
        <List.EmptyView
          icon={Icon.Pause}
          title={data.message}
          description="Starte in Flowline ein To-do oder eine Session."
        />
      ) : (
        <List.EmptyView
          icon={Icon.Document}
          title="Keine Dokumente"
          description="Dieses To-do hat keine Dokumente."
        />
      )}
      <List.Section title={data?.title ?? undefined} subtitle={data?.hint ?? data?.course ?? undefined}>
        {documents.map((doc, index) => (
          <List.Item
            key={`${index}-${doc.title}`}
            title={doc.title}
            icon={Icon.Document}
            accessories={doc.page_label ? [{ text: doc.page_label }] : []}
            actions={
              <ActionPanel>
                <Action title="PDF öffnen" icon={Icon.Document} onAction={() => openFile(doc.pdf, "PDF")} />
                <Action
                  title="Markdown-Datei öffnen"
                  icon={Icon.Text}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={() => openFile(doc.md, "Markdown")}
                />
                <Action
                  title="Im Finder zeigen"
                  icon={Icon.Finder}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                  onAction={() => openFile(doc.pdf ?? doc.md, doc.pdf ? "PDF" : "Markdown", true)}
                />
                {doc.pdf || doc.md ? (
                  <Action.CopyToClipboard
                    title="Pfad kopieren"
                    content={(doc.pdf ?? doc.md) as string}
                    shortcut={Keyboard.Shortcut.Common.CopyPath}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
