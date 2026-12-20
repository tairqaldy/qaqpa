"use client";

// Section 02b: the 58-second launch film, right under the proof strip, so a visitor (a judge first) gets the whole
// product in one minute before the sections that explain it. Section 07b holds the full silent demo.

import { VideoCard } from "@/components/landing/parts/video-card";
import { Section } from "@/components/primitives/section";
import { useT } from "@/lib/i18n";
import { film } from "@/lib/i18n/landing/film";

export function Film() {
  const t = useT(film);
  return (
    <Section id="film" align="center" label={t("filmLabel")} title={t("filmH2")}>
      <VideoCard
        src="/media/qaqpa-launch.mp4"
        poster="/media/qaqpa-launch.jpg"
        ratio="16 / 9"
        playLabel={t("filmPlay")}
        cta={t("play")}
        length="0:58"
        className="mx-auto max-w-[1000px]"
      />
    </Section>
  );
}

/** Section 07b: the full walkthrough of the live site and the bot, no sound, sped up (1:58). */
export function Demo() {
  const t = useT(film);
  return (
    <Section id="demo" align="center" label={t("demoLabel")} title={t("demoH2")} lead={t("demoLead")}>
      <VideoCard
        src="/media/qaqpa-demo.mp4"
        poster="/media/qaqpa-demo.jpg"
        ratio="16 / 10"
        playLabel={t("demoPlay")}
        cta={t("play")}
        length="1:58"
        muted
        className="mx-auto max-w-[960px]"
      />
    </Section>
  );
}
