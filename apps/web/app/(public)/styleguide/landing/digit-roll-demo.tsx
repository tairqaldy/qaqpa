"use client";

import { useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { DigitRoll } from "@/components/landing/parts/digit-roll";
import { Button } from "@/components/ui/button";
import { groupDigits } from "@/lib/format";

const START = 4_762_960;

/** Styleguide only: a sample block height and a button that adds one, so the roll can be checked by hand. */
export function DigitRollDemo() {
  const [height, setHeight] = useState(START);
  return (
    <div className="grid gap-4">
      <p className="text-amount-xl" aria-live="polite">
        <DigitRoll text={groupDigits(String(height))} />
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setHeight((h) => h + 1)}>
          <Plus aria-hidden />
          Add 1
        </Button>
        <Button variant="ghost" onClick={() => setHeight(START)}>
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </div>
    </div>
  );
}
