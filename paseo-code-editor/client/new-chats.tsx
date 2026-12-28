import { type PluginComposer, useComposer } from "@getpaseo/plugin/client";
import { useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { View } from "react-native";

/** By item, since the settings of a prompt can hold a second one while they are open. */
const byItem = new Map<string, PluginComposer>();
const listeners = new Set<() => void>();
let composers: readonly PluginComposer[] = [];

/**
 * The prompts on screen whose chats have not started yet, in no particular order. Paseo names no
 * composer before the agent has started, so each prompt tells about its own, through the item below.
 */
export function useNewChats(): readonly PluginComposer[] {
  return useSyncExternalStore(subscribe, () => composers);
}

/**
 * Goes into every prompt and shows nothing. In a narrow one, as on the phone, Paseo leaves it out
 * until the sheet with the settings of the prompt is open.
 */
export function NewChatItem() {
  const id = useId();
  const composer = useComposer();
  // Paseo keeps the tabs that were open before, also those of other workspaces, hidden and thus
  // without a size. Its web and desktop apps suspend a hidden chat before that is reported, which
  // ends the layout effect below instead.
  const [shown, setShown] = useState(false);
  const isNew = composer.context === "draft";
  useLayoutEffect(() => {
    if (!isNew || !shown) return;
    byItem.set(id, composer);
    publish();
    return () => {
      byItem.delete(id);
      publish();
    };
  }, [id, composer, isNew, shown]);
  if (!isNew) return null;
  return (
    <View
      style={markerStyle}
      onLayout={({ nativeEvent }) => setShown(nativeEvent.layout.height > 0)}
    />
  );
}

/** Takes no room between the controls. */
const markerStyle = { position: "absolute", width: 1, height: 1 } as const;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish() {
  composers = [...new Set(byItem.values())];
  for (const listener of listeners) listener();
}
