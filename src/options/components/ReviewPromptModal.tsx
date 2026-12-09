import { XMarkIcon, StarIcon } from "@heroicons/react/24/outline";
import React, { useState } from "react";
import { isFirefox } from "@src/helpers/browserDetect";

const CHROME_REVIEW_URL =
  "https://chromewebstore.google.com/detail/shaderamp/pbgkhemojiabmajgkcgjelgpnpoddcgl";
const FIREFOX_REVIEW_URL = "https://addons.mozilla.org/firefox/addon/shaderamp/";

type Props = {
  isOpen: boolean;
  /** showAgain: whether the prompt should appear again on the next Options page load. */
  onClose: (showAgain: boolean) => void;
};

export default function ReviewPromptModal({ isOpen, onClose }: Props) {
  const [showAgain, setShowAgain] = useState(true);

  if (!isOpen) return null;

  const firefox = isFirefox();
  const storeName = firefox ? "Firefox Add-ons" : "Chrome Web Store";
  const reviewUrl = firefox ? FIREFOX_REVIEW_URL : CHROME_REVIEW_URL;
  const close = () => onClose(showAgain);

  return (
    <>
      <div className="justify-center flex overflow-x-hidden overflow-y-auto fixed inset-0 z-50 py-6 outline-none focus:outline-none">
        {/* Backdrop */}
        <div className="fixed inset-0" onClick={close} />

        {/* Dialog */}
        <div className="relative w-full max-w-lg mx-4 my-auto">
          <div className="flex flex-col rounded-lg bg-white dark:bg-gray-800 shadow-2xl">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center space-x-2">
                <StarIcon className="w-5 h-5 text-yellow-400" />
                <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Enjoying ShaderAmp?</h2>
              </div>
              <button
                onClick={close}
                className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-gray-600 transition-colors"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4 text-sm text-gray-700 dark:text-gray-300">
              <p>
                ShaderAmp is a free, open source hobby project. If you like it, a
                rating on the {storeName} helps other people find it, and it
                keeps us motivated.
              </p>
              <a
                href={reviewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 transition-colors"
              >
                <StarIcon className="w-4 h-4" />
                <span>Rate on {storeName}</span>
              </a>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 dark:border-gray-700">
              <label className="flex items-center space-x-2 text-sm text-gray-600 dark:text-gray-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAgain}
                  onChange={(e) => setShowAgain(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>Show again next time</span>
              </label>
              <button
                onClick={close}
                className="px-4 py-2 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
              >
                OK
              </button>
            </div>

          </div>
        </div>
      </div>
      <div className="opacity-25 fixed inset-0 z-40 bg-black" />
    </>
  );
}
