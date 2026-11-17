// Dokument öffnen: Ziel des Links „In Raycast öffnen“ an den Dokumenten eines Lernplan-To-dos in
// Flowline (raycast://extensions/luke_stark/flowline-todo/open-document?arguments=…). Der Browser
// darf keine Dateien auf dem Rechner öffnen, Raycast schon. Nur vorhandene PDF-Dateien.

import { LaunchProps, open, showHUD } from "@raycast/api";
import { statSync } from "node:fs";

import { documentPathError } from "./lib/core";

export default async function Command(props: LaunchProps<{ arguments: { path: string } }>) {
  const path = props.arguments.path.trim();
  const problem = documentPathError(path);
  if (problem) {
    await showHUD(`✗ ${problem}`);
    return;
  }
  try {
    if (!statSync(path).isFile()) throw new Error();
  } catch {
    await showHUD("✗ Datei nicht gefunden (Ordner mit Unterlagen im Fach prüfen)");
    return;
  }
  await open(path);
  await showHUD("✓ Geöffnet");
}
