import browser from "webextension-polyfill";
import { modelId, originalImage } from "../civitai/gallery";
import { crossOriginFetch } from "./fetcher";

type CCFetchMessage = {
  type: "CC_FETCH";
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};

type CCCFBridgeMessage = {
  type: "CC_CF_BRIDGE";
  host: string;
  excluded: string[];
};

type CivitaiDownloadMessage = {
  type: "CC_CIVITAI_DOWNLOAD";
  model: string;
  id: string;
  url: string;
};

type CCMessage = CCFetchMessage | CCCFBridgeMessage | CivitaiDownloadMessage;

browser.runtime.onMessage.addListener((msg: unknown, sender: browser.Runtime.MessageSender) => {
  const message = msg as CCMessage;

  if (message.type === "CC_CIVITAI_DOWNLOAD") {
    const model = sender.url && modelId(new URL(sender.url));
    if (
      !model ||
      model !== message.model ||
      sender.frameId !== 0 ||
      typeof message.id !== "string" ||
      !/^\d+$/.test(message.id) ||
      typeof message.url !== "string"
    )
      return;
    const image = originalImage(message.url);
    if (!image) return;
    return browser.downloads
      .download({
        url: image.url,
        filename: `Civitai/${model}/${message.id}.${image.extension}`,
        conflictAction: "uniquify",
        saveAs: false,
      })
      .then(
        () => true,
        () => false,
      );
  }

  if (message.type === "CC_FETCH") {
    return crossOriginFetch(message.url, message.method, message.headers, message.body)
      .then((data) => ({ data }))
      .catch((err: Error) => ({ error: err.message }));
  }

  if (message.type === "CC_CF_BRIDGE") {
    const tabId = sender.tab?.id;
    if (tabId == null) return;
    browser.tabs
      .sendMessage(
        tabId,
        { type: "CC_CF_PARENT", host: message.host, excluded: message.excluded },
        { frameId: 0 },
      )
      .catch(() => {});
    return Promise.resolve({ status: "forwarded" });
  }
});
