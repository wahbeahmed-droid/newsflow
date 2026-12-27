import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackColor, nextPaletteColor, PALETTE } from "../lib/genres";
import { cleanQuery, developmentSearchFilter } from "../lib/search";
import { pickVoice } from "../lib/speech";

test("fallbackColor is steady and comes from the palette", () => {
  assert.equal(fallbackColor("Health"), fallbackColor("health"));
  assert.ok(PALETTE.includes(fallbackColor("anything at all")));
});

test("nextPaletteColor skips colours already in use", () => {
  assert.equal(nextPaletteColor([]), PALETTE[0]);
  assert.equal(nextPaletteColor([PALETTE[0], PALETTE[1]]), PALETTE[2]);
});

test("cleanQuery removes characters that would break a filter", () => {
  assert.equal(cleanQuery("  rate,(cut)*50% "), "rate cut 50");
  assert.equal(cleanQuery("it's \"quoted\""), "it s quoted");
});

test("developmentSearchFilter combines text and story ids", () => {
  assert.equal(
    developmentSearchFilter("storm", ["a", "b"]),
    "title.ilike.*storm*,source_name.ilike.*storm*,story_id.in.(a,b)"
  );
  assert.equal(developmentSearchFilter("storm", []), "title.ilike.*storm*,source_name.ilike.*storm*");
});

test("pickVoice prefers a British voice, in the order we like", () => {
  const voices = [
    { name: "Samantha", lang: "en-US" },
    { name: "Karen", lang: "en-AU" },
    { name: "Google UK English Female", lang: "en-GB" },
    { name: "Daniel", lang: "en-GB" },
  ];
  assert.equal(pickVoice(voices)?.name, "Daniel");
  assert.equal(pickVoice(voices, "Samantha")?.name, "Samantha"); // your choice wins
  assert.equal(pickVoice(voices, "Gone")?.name, "Daniel"); // unknown choice is ignored
});

test("pickVoice falls back to English, then to nothing", () => {
  assert.equal(pickVoice([{ name: "Anna", lang: "de-DE" }, { name: "Sam", lang: "en-US" }])?.name, "Sam");
  assert.equal(pickVoice([{ name: "Anna", lang: "de-DE" }]), null);
  assert.equal(pickVoice([]), null);
});
