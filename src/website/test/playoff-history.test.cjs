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
        },
        removeItem(key) {
            delete storage[key];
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
    context.gameAlerts = [];
    context.ShowGameAlert = message => context.gameAlerts.push(message);
    return { context, storage };
}

test('playoff seasons persist by year and historical seasons load read-only', () => {
    const { context, storage } = createPage();
    const key = 'footballPlayoffHistory';

    context.OpenPlayoffs();
    context.SimAllPlayoffs();
    const savedDocument = JSON.parse(storage[key]);
    assert.equal(savedDocument.version, 1);
    const saved = savedDocument.seasons;
    const currentYear = String(new Date().getFullYear());
    assert.ok(saved[currentYear]);
    assert.ok(context.playoffs.winnerOf(saved[currentYear].superBowl));
    assert.equal(context.playoffView().year, currentYear);
    assert.equal(context.playoffView().canEdit, true);

    context.NewPlayoffSeason();
    const nextYear = String(Number(currentYear) + 1);
    assert.equal(context.selectedPlayoffYear(), nextYear);
    assert.equal(context.playoffView().year, nextYear);
    const seasonsWithNextYear = JSON.parse(storage[key]).seasons;
    assert.ok(seasonsWithNextYear[currentYear]);
    assert.ok(seasonsWithNextYear[nextYear]);

    const previousYear = String(Number(currentYear) - 1);
    const previousBracket = context.playoffs.createBracket(
        context.playoffs.generateSeason(context.MODULES.GameVariables.Teams));
    previousBracket.year = previousYear;
    seasonsWithNextYear[previousYear] = previousBracket;
    storage[key] = JSON.stringify({ version: 1, seasons: seasonsWithNextYear });

    context.LoadPlayoffYear(null, { target: { value: previousYear } });
    assert.equal(context.playoffView().year, previousYear);
    assert.equal(context.playoffView().canEdit, false);
    assert.equal(context.canEditSelectedPlayoffYear(), false);
    assert.ok(context.playoffYears().includes(previousYear));

    const team = context.playoffView().conferences[0].standings[0];
    const rawSeason = seasonsWithNextYear[previousYear].season;
    const rawTeam = rawSeason.teams[rawSeason.conferences.AFC.standings[0]];
    assert.equal(team.pointDifferential, team.pointsFor - team.pointsAgainst);
    const formatPercentage = record => {
        const games = record.wins + record.losses + record.ties;
        return ((record.wins + record.ties / 2) / games).toFixed(3).replace(/^0/, '');
    };
    assert.equal(team.overallWinPercentage, formatPercentage(rawTeam.overall));
    assert.equal(team.divisionWinPercentage, formatPercentage(rawTeam.divisionRecord));

    const historicalJSON = storage[key];
    context.SimAllPlayoffs();
    assert.equal(storage[key], historicalJSON);

    const invalidJSON = JSON.stringify({ version: 2, seasons: saved });
    context.ImportPlayoffHistory(invalidJSON);
    assert.equal(storage[key], historicalJSON);
    assert.ok(context.gameAlerts.at(-1).includes('version 1'));

    context.ImportPlayoffHistory(JSON.stringify({ version: 1, seasons: { [currentYear]: saved[currentYear] } }));
    assert.equal(context.adminImportRequested(), true);
    assert.equal(storage[key], historicalJSON);
    context.ConfirmPlayoffHistoryImport();
    assert.deepEqual(Object.keys(JSON.parse(storage[key]).seasons), [currentYear]);
    context.ResetPlayoffHistory();
    assert.equal(storage[key], undefined);
    assert.deepEqual(Array.from(context.playoffYears()), [currentYear]);
});
