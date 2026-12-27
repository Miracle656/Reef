"use client";

import { useCallback, useEffect, useRef } from "react";

/** Whether what asked for something is still on the screen when the answer comes. */
export function useHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}

/** Whether the page it was on has been left since. Drawn anew on the same page, as in a list that fills up, isn't leaving. */
export function useLeft() {
  const here = useHere();
  const page = useRef("");
  useEffect(() => {
    page.current = window.location.pathname;
  }, []);
  return useCallback(() => !here.current && window.location.pathname !== page.current, [here]);
}
