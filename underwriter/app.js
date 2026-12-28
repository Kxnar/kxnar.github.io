(() => {
  // game.ts
  var payout = 100;
  var maxPrice = 100;
  var profiles = [
    ["Early Birds", "They warm up with yesterday\u2019s puzzle.", 8],
    ["Commuters", "They play until the train pulls in.", 18],
    ["Lunch Club", "They trade hints over sandwiches.", 27],
    ["Speedsters", "They race the clock and skip checks.", 39],
    ["Night Owls", "They start just before midnight.", 53]
  ];
  function round(date) {
    const day = date.toISOString().slice(0, 10);
    let seed = Number(day.replace(/-/g, ""));
    function random() {
      seed = seed * 48271 % 2147483647;
      return seed / 2147483647;
    }
    random();
    random();
    const clubs2 = profiles.map(([name, story, base]) => {
      const risk = base + (random() - 0.5) * 20;
      const history = [0, 0, 0, 0, 0];
      const players = Array.from({ length: 20 }, () => {
        const chance = Math.max(2, risk + (random() - 0.5) * 16) / 100;
        for (let i = 0; i < history.length; i++) {
          if (random() < chance) history[i]++;
        }
        const budget = Math.round(chance * payout * (1.25 + random() * 0.35));
        return { budget, failed: random() < chance };
      });
      return { name, story, history, players };
    });
    const pastFailures = clubs2.flatMap((c) => c.history).reduce((a, b) => a + b);
    const average = Math.round(payout * pastFailures / (5 * 20 * clubs2.length));
    return { day, clubs: clubs2, average };
  }
  function settle(game2, price) {
    if (!Number.isInteger(price) || price < 1 || price > maxPrice) {
      throw new RangeError("Choose a whole dollar price from 1 to 100");
    }
    let buyers = 0;
    let claims = 0;
    for (const club of game2.clubs) {
      for (const player of club.players) {
        if (player.budget < price) continue;
        buyers++;
        if (player.failed) claims++;
      }
    }
    const premiums = buyers * price;
    const paid = claims * payout;
    return {
      price,
      buyers,
      claims,
      premiums,
      paid,
      profit: premiums - paid,
      lossRatio: premiums ? paid / premiums : null
    };
  }
  function bestPrice(game2) {
    let best = settle(game2, 1);
    for (let price = 2; price <= maxPrice; price++) {
      const result = settle(game2, price);
      if (result.profit > best.profit) best = result;
    }
    return best;
  }

  // app.ts
  var game = round(/* @__PURE__ */ new Date());
  var main = document.querySelector("main");
  document.querySelector("time").textContent = game.day + " UTC";
  var money = (n) => (n < 0 ? "\u2212$" : "$") + Math.abs(n).toLocaleString("en-US");
  var badges = ["\u2733", "\u25B2", "\u25CF", "\u03DF", "\u263E"];
  function screen(step, title, intro, body) {
    main.innerHTML = `
    <small>0${step} / 03 &nbsp; \xB7 &nbsp; DAILY PUZZLE INSURANCE</small>
    <h1>${title}</h1><p>${intro}</p>
    <div class="layout">${body}</div>`;
    main.focus();
    window.scrollTo(0, 0);
  }
  function clubs(price) {
    const reveal = price !== void 0;
    const rows = game.clubs.map((club, i) => {
      const cells = price === void 0 ? club.history.map((n) => `<span style="--level:${n / 20}">${n}</span>`).join("") : club.players.map((p) => {
        const covered = p.budget >= price;
        const label = (covered ? "Insured" : "Uninsured") + (p.failed ? " failed" : " solved");
        return `<span class="${covered ? "covered" : ""}" title="${label}" aria-label="${label}" role="img">${p.failed ? "\xD7" : "\xB7"}</span>`;
      }).join("");
      const count = reveal ? club.players.filter((p) => p.failed && p.budget >= price).length : "";
      return `<div class="row">
      <i aria-hidden="true">${badges[i]}</i>
      <div><b>${club.name}</b><p>${club.story}</p></div>
      <div class="${reveal ? "players" : "days"}">${cells}</div>
      <strong>${count}</strong>
    </div>`;
    }).join("");
    return `<section>
    <div class="labels"><span>Club \xB7 20 each</span><span>${reveal ? "Players" : "Failures \xB7 last 5 days"}</span><span>${reveal ? "Claims" : "Buyers"}</span></div>
    ${rows}
    <footer>${reveal ? "Purple = insured &nbsp; \xB7 &nbsp; \xD7 failed &nbsp; \xB7 &nbsp; dot solved" : `Oldest to newest &nbsp; \xB7 &nbsp; Average cost per player <b>${money(game.average)}</b>`}</footer>
  </section>`;
  }
  function quote(price) {
    screen(1, "Price the risk.", `Set one price for all 100 players. You pay $${payout} for each buyer who fails tomorrow\u2019s puzzle.`, `
    ${clubs()}
    <aside>
      <label for="price">Price per player</label>
      <output for="price"></output>
      <input type="range" id="price" min="1" max="${maxPrice}" value="${price}">
      <div class="limits"><span>$1</span><span>$${maxPrice}</span></div>
      <div id="totals" aria-live="polite"></div>
      <button>Lock price \u2192</button>
      <p>Watch who stays as you raise the price. Each player knows their own risk.</p>
    </aside>`);
    const slider = main.querySelector("input");
    function update() {
      price = slider.valueAsNumber;
      main.querySelector("output").value = money(price);
      main.querySelectorAll(".row strong").forEach((el, i) => {
        el.textContent = String(game.clubs[i].players.filter((p) => p.budget >= price).length);
      });
      const { buyers, premiums } = settle(game, price);
      main.querySelector("#totals").innerHTML = line("Players covered", buyers + " / 100") + line("Premiums", money(premiums));
    }
    slider.oninput = update;
    update();
    main.querySelector("button").onclick = () => results(price);
  }
  function line(label, value) {
    return `<div class="line"><span>${label}</span><b>${value}</b></div>`;
  }
  function results(price) {
    const r = settle(game, price);
    const failed = game.clubs.flatMap((c) => c.players).filter((p) => p.failed).length;
    screen(2, "The results are in.", `${failed} players failed the puzzle. You covered ${r.claims} of them at ${money(price)} per player.`, `
    ${clubs(price)}
    <aside><small>Claims paid</small><output>${money(r.paid)}</output>
      ${line("Players covered", String(r.buyers))}
      ${line("Premiums", money(r.premiums))}
      ${line("Claims / premiums", r.lossRatio === null ? "N/A" : Math.round(r.lossRatio * 100) + "%")}
      <button>See final profit \u2192</button>
      <p>${r.buyers ? "Above 100% means claims cost more than you collected." : "Nobody bought cover, so there\u2019s no ratio to calculate."}</p>
    </aside>`);
    main.querySelector("button").onclick = () => finish(price);
  }
  function finish(price) {
    const r = settle(game, price);
    const best = bestPrice(game);
    const average = settle(game, game.average);
    screen(
      3,
      r.profit > 0 ? "You made a profit." : r.profit ? "You took a loss." : "You broke even.",
      `You collected ${money(r.premiums)} and paid out ${money(r.paid)} in claims.`,
      `
    <section class="recap">
      <h2>Profit by price</h2>
      ${line("Your price \xB7 " + money(price), money(r.profit))}
      ${line("Average cost \xB7 " + money(game.average), money(average.profit))}
      ${line("Best in hindsight \xB7 " + money(best.price), money(best.profit))}
      <h2>Why the average can lose</h2>
      <p>Safer players often skip cover at the average price, so you\u2019re left paying for a riskier group.</p>
    </section>
    <aside><small>Final profit</small><output>${money(r.profit)}</output>
      ${line("Behind best", money(best.profit - r.profit))}
      <button>Try another price \u21BB</button>
      <p>Same players, same outcomes. A new round arrives at midnight UTC.</p>
    </aside>`
    );
    main.querySelector("button").onclick = () => quote(price);
  }
  quote(game.average);
})();
