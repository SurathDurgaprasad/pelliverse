// PelliVerse site settings. Edit this file after you fork the repo; no build step is needed.
window.PELLIVERSE_CONFIG = {
  // Where the invitation API runs.
  //   ""  (default) = the same site. If no API answers there (for example on GitHub Pages), the
  //       invitation runs as a demo with the sample guests, and RSVPs stay in the visitor's browser.
  //   "https://pelliverse.onrender.com" = your free Render web service (see README, "Deploy the backend free on Render").
  apiBase: "https://pelliverse.onrender.com",
  // true = always run the browser demo, false = never (show an error if the API is down), "auto" = as above.
  demo: "auto",
  // Claude model for "Write my invitation wording" on make.html. Visitors use their own API key.
  model: "claude-opus-5-6",
};
