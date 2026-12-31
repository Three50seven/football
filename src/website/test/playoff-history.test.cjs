const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (relativePath) => fs.readFileSync(
    path.join(__dirname, '..', 'wwwroot', 'scripts', relativePath), 'utf8');

function observable(initial) {
    let value = initial;
    return function (next) {
        if (!arguments.length) return value;
        value = next;
    };
}

function createPage(storage = {}) {
    const localStorage = {
        getItem(key) {
            return storage[key] || null;
        },
        setItem(key, value) {
            storage[key] = value;
        }
    };
    const context = vm.createContext({
        MODULES: {},
        console: { log() {} },
        window: { localStorage },
        jQuery: {},
        ko: {
            observable,
            observableArray: observable,
            computed: callback => callback
        },
        HELPERS: {},
        sim: {
            simScore: () => ({ homeTeam: { total: 20 }, awayTeam: { total: 10 } }),
            breakTie: score => score
        }
    });

    for (const file of [
        'modules/constants.js',
        'modules/constructors.js',
        'modules/game.variables.js',
        'view-models/playoffs/playoffs.js'
    ])
        vm.runInContext(read(file), context);

    context.HELPERS.getTeamInfo = teamId => context.MODULES.GameVariables.Teams.find(team => team.teamId === teamId);
    vm.runInContext(read('view-models/playoffs/playoffs.model.js'), context);
    context.ResetTeams = () => {};
    context.ShowGameAlert = () => {};
    return { context, storage };
}

test('playoff seasons persist by year and historical seasons load read-only', () => {
    const { context, storage } = createPage();
    const key = 'footballPlayoffHistory';

    context.OpenPlayoffs();
    context.SimAllPlayoffs();
    const saved = JSON.parse(storage[key]);
    const currentYear = String(new Date().getFullYear());
    assert.ok(saved[currentYear]);
    assert.ok(context.playoffs.winnerOf(saved[currentYear].superBowl));
    assert.equal(context.playoffView().year, currentYear);

    const previousYear = String(Number(currentYear) - 1);
    const previousBracket = context.playoffs.createBracket(
        context.playoffs.generateSeason(context.MODULES.GameVariables.Teams));
    previousBracket.year = previousYear;
    saved[previousYear] = previousBracket;
    storage[key] = JSON.stringify(saved);

    context.LoadPlayoffYear(null, { target: { value: previousYear } });
    assert.equal(context.playoffView().year, previousYear);
    assert.equal(context.canEditSelectedPlayoffYear(), false);
    assert.ok(context.playoffYears().includes(previousYear));

    const team = context.playoffView().conferences[0].standings[0];
    assert.equal(team.pointDifferential, team.pointsFor - team.pointsAgainst);
    assert.match(team.overallPercentages, /^\d+\.\d% \/ \d+\.\d% \/ \d+\.\d%$/);
    assert.match(team.divisionPercentages, /^\d+\.\d% \/ \d+\.\d% \/ \d+\.\d%$/);

    const historicalJSON = storage[key];
    context.SimAllPlayoffs();
    assert.equal(storage[key], historicalJSON);
});
