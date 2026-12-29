// @ts-check
// What the player meets before the game: the title screen over their drifting world, and the introduction, a
// film without words from the first light to the ships that leave (`src/render/film/`). This opens and closes
// them, keeps their time and their music, and tells the game how its own views are to be drawn meanwhile.

import * as THREE from "three";
import { IntroSounds } from "../../audio/intro-sounds.js";
import { OpeningMusic } from "../../audio/opening-music.js";
import { Film } from "../../render/film/film.js";
import { FILM_SECONDS, titleAt } from "../../render/film/voyage.js";
import { TitleScreen } from "./title-screen.js";

/**
 * @typedef {object} OpeningHost
 * @property {import("../../render/space/space-camera.js").SpaceNavigator} nav
 * @property {THREE.Vector3} sun the direction of the sun in the planet's frame
 * @property {() => void} placeSun put the sun back over the first pool's morning
 * @property {import("../../audio/engine.js").AudioEngine} audio
 * @property {(seed: string, kind: string) => void} startWorld make a new game's world
 * @property {() => string} seed
 * @property {() => import("../../core/world.js").World} world the home world's fields
 * @property {() => void} fitPlanet the whole globe over the first pool, at once
 * @property {(dark: boolean) => void} fade
 * @property {() => boolean} ready whether the world's ground is there to be seen
 * @property {Omit<import("./title-screen.js").TitleHandlers, "begin" | "watchIntro" | "openPlanet">} title
 */

/** Seconds the screen takes to go dark or come back (`#fade` in index.html). */
const FADE = 0.35;
/** Longest the screen stays dark for a world still being made, seconds. */
const LONGEST_WAIT = 8;
export class Opening {
  /**
   * @param {HTMLElement} titleRoot
   * @param {HTMLElement} introRoot
   * @param {OpeningHost} host
   */
  constructor(titleRoot, introRoot, host) {
    this.host = host;
    this.titleRoot = titleRoot;
    this.introRoot = introRoot;
    /** @type {"title" | "intro" | null} */
    this.phase = null;
    /** Seconds into the title or the introduction. */
    this.time = 0;
    /** Whether the title comes back after the introduction (it was only watched again). */
    this.again = false;
    /** A change waiting for the screen to be dark. @type {ReturnType<typeof setTimeout> | undefined} */
    this.waiting = undefined;
    /** Seconds the screen has been dark for the world to be made, or null: time stands still until it is. @type {number | null} */
    this.dark = null;
    this.film = new Film(host);
    this.sounds = new IntroSounds(host.audio);
    this.music = new OpeningMusic(host.audio);
    this.title = new TitleScreen(titleRoot, {
      ...host.title,
      begin: (seed, intro, kind) => this.through(() => {
        host.startWorld(seed, kind);
        if (intro) this.playIntro(false);
        else this.toPlanet();
      }),
      watchIntro: () => this.through(() => this.playIntro(true)),
      openPlanet: () => this.through(() => this.toPlanet()),
    });
    const skip = document.createElement("button");
    skip.type = "button";
    skip.className = "intro-skip";
    skip.innerHTML = "Skip <kbd>Esc</kbd>";
    skip.addEventListener("click", () => this.skip());
    introRoot.append(skip);
  }

  /** Whether the title or the introduction is up. */
  get active() {
    return this.phase !== null;
  }

  /** Do something with the screen dark. @param {() => void} act */
  through(act) {
    if (this.waiting !== undefined) return;
    this.host.fade(true);
    this.titleRoot.classList.add("leaving");
    this.waiting = setTimeout(() => {
      this.waiting = undefined;
      act();
      if (!this.active) this.host.fade(false);
    }, FADE * 1000 + 30);
  }

  /** @param {"title" | "intro" | null} phase */
  enter(phase) {
    this.phase = phase;
    this.titleRoot.classList.remove("leaving");
    this.time = 0;
    this.host.placeSun();
    if (phase === "intro") this.film.begin();
    else this.film.end();
    this.host.nav.staged = phase ? (dt) => this.stage(dt) : null;
    // Dark until the first picture is whole.
    this.dark = phase ? 0 : null;
    if (phase) this.host.fade(true);
    if (phase) document.body.dataset.opening = phase;
    else delete document.body.dataset.opening;
    this.introRoot.hidden = phase !== "intro";
    if (phase === "title") this.title.open();
    else this.title.close();
    if (phase !== "intro") this.sounds.stop();
  }

  openTitle() {
    this.enter("title");
  }

  /** @param {boolean} again whether to come back to the title when it ends */
  playIntro(again) {
    this.again = again;
    this.enter("intro");
  }

  /** Leave for the planet, its panel and the choice of a pool, at once. */
  toPlanet() {
    this.enter(null);
    this.host.fitPlanet();
  }

  /** Leave with the camera where another view will put it (a loaded game, a play-test jump). */
  leave() {
    if (!this.active) return;
    clearTimeout(this.waiting);
    this.waiting = undefined;
    this.host.fade(false);
    this.toPlanet();
  }

  skip() {
    if (this.phase !== "intro") return;
    this.sounds.stop();
    this.through(() => (this.again ? this.openTitle() : this.toPlanet()));
  }

  /**
   * @param {string} key
   * @returns {boolean} whether it was used
   */
  key(key) {
    if (this.phase === "intro" && key === "Escape") {
      this.skip();
      return true;
    }
    return this.phase === "title" && this.title.key(key);
  }

  /**
   * Put the camera, the sun and the galaxy where this moment has them.
   * @param {number} dt
   */
  stage(dt) {
    const { nav, sun } = this.host;
    if (this.dark !== null && this.waiting === undefined) {
      this.dark += dt;
      if (this.dark > 0.2 && (this.host.ready() || this.dark > LONGEST_WAIT)) {
        this.dark = null;
        this.host.fade(false);
      }
    }
    const before = this.time;
    // Before the first light, the dark lasts until all of the film is made.
    if (this.dark === null && !(this.phase === "intro" && this.film.waits(this.time, dt))) this.time += dt;
    if (this.phase === "title") {
      nav.place(titleAt(this.time));
      return;
    }
    this.film.place(this.time);
    if (this.waiting === undefined) this.sounds.play(before, this.time);
    if (this.time < FILM_SECONDS || this.waiting !== undefined) return;
    this.through(() => (this.again ? this.openTitle() : this.toPlanet()));
  }

  /** Keep the opening's own music going, or let it fade once the game has begun. */
  updateMusic() {
    this.music.update(this.phase, this.time, this.dark !== null);
  }

  /** How much of the toy-globe look the world has (`PlanetView.toy`): it is shown for its size here. */
  get toy() {
    return this.active ? 0.12 : 1;
  }

  /** How bare the land is drawn, 0..1 (`uParched`), or null when the game says. */
  get bare() {
    return this.phase === "intro" ? this.film.look.bare : null;
  }

  /** Whether the world is drawn with no growth and no clouds (`PlanetView.plain`): the film brings its own. */
  get plain() {
    return this.phase === "intro";
  }

  /** How the system is shown (`SystemView.update`): as it is, not as a map. Nothing when the game shows it. */
  get systemLook() {
    if (this.phase === "title") return { starlight: 1 };
    if (this.phase !== "intro") return {};
    const { starlight, flare, worlds } = this.film.look;
    return { starlight, flare, worlds, moons: 0 };
  }

  /** Whether the young world hides the living one entirely, so that it need not be drawn. */
  get covers() {
    return this.phase === "intro" && this.film.look.covers;
  }

  /** Whether the film hides all of space. */
  get covered() {
    return this.phase === "intro" && this.film.covered;
  }

  /**
   * How far the view is moved aside, css pixels: on the title the world stands clear of the menu.
   * @param {number} w
   * @param {number} h
   * @returns {[number, number]}
   */
  shift(w, h) {
    if (this.phase !== "title") return [0, 0];
    return w > 760 ? [w * 0.22, h * 0.03] : [0, -h * 0.22];
  }

  /**
   * Draw the film's own scenes over the space views.
   * @param {THREE.WebGLRenderer} renderer
   * @param {import("../../render/space/system-view.js").SystemView} system
   * @param {number} aspect
   */
  renderFilm(renderer, system, aspect) {
    if (this.phase === "intro") this.film.render(renderer, system, aspect);
  }
}
