import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SetupPerson } from "./setup-people";

const { hasPerson, parseProfiles, problemWithLinks, profileKey, resolvePerson } = (await import(
  `./setup-people${".ts"}`
)) as typeof import("./setup-people");

const person = (key: string, input: string, steamId64?: string): SetupPerson => ({
  key,
  input,
  name: key,
  avatarUrl: "",
  steamId64,
  status: "public",
});

describe("setup page people", () => {
  it("reads several pasted links at once", () => {
    assert.deepEqual(
      parseProfiles("https://steamcommunity.com/id/Alex/\n https://steamcommunity.com/profiles/76561190000000001, sam;"),
      ["https://steamcommunity.com/id/Alex/", "https://steamcommunity.com/profiles/76561190000000001", "sam"]
    );
    assert.deepEqual(parseProfiles("  \n "), []);
  });

  it("counts one profile once, however it is written", () => {
    assert.deepEqual(parseProfiles("steamcommunity.com/id/Alex http://steamcommunity.com/id/alex/?l=english alex"), [
      "steamcommunity.com/id/Alex",
    ]);
    assert.equal(profileKey("https://steamcommunity.com/profiles/76561190000000001/games/"), "76561190000000001");
  });

  it("reads the short link and the friend code from Steam's own invite page", () => {
    // Account 22202 is 0x56ba.
    assert.deepEqual(parseProfiles("https://s.team/p/hjqp/ABCDEFGH"), ["76561197960287930"]);
    assert.deepEqual(parseProfiles("100000000"), ["76561198060265728"]);
  });

  it("explains text that can't be a profile instead of looking it up", () => {
    assert.match(problemWithLinks("  ") ?? "", /first/);
    assert.match(problemWithLinks("https://store.steampowered.com/app/1245620") ?? "", /isn't a Steam profile/);
    assert.match(problemWithLinks("hello my name") ?? "", /display name/);
    for (const fine of ["alex", "alex, sam", "alex\nsam", "steamcommunity.com/id/alex sam", "76561190000000001"]) {
      assert.equal(problemWithLinks(fine), null, fine);
    }
    assert.deepEqual(parseProfiles("hello my name"), []);
    assert.deepEqual(parseProfiles("alex, https://youtube.com/x"), ["alex"]);
  });

  it("finds someone by link or by their looked-up id", () => {
    const people = [person("a", "steamcommunity.com/id/alex", "76561190000000001")];
    assert.equal(hasPerson(people, "alex"), true);
    assert.equal(hasPerson(people, "76561190000000001"), true);
    assert.equal(hasPerson(people, "sam"), false);
  });

  it("drops a row that turns out to be someone already listed", () => {
    const people = [person("a", "alex", "1"), person("b", "alex-old-link")];
    assert.deepEqual(resolvePerson(people, "b", { steamId64: "1" }).map((p) => p.key), ["a"]);
    assert.equal(resolvePerson(people, "b", { steamId64: "2", name: "Sam" })[1].name, "Sam");
    // Someone removed while their lookup was running stays removed.
    assert.equal(resolvePerson(people, "gone", { steamId64: "3" }).length, 2);
  });
});
