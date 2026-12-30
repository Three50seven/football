const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'scripts', 'view-models', 'football.js'), 'utf8');

function observable(initial) {
    let value = initial;
    const subscribers = [];
    const result = function (next) {
        if (!arguments.length) return value;
        value = next;
        subscribers.forEach((subscriber) => subscriber(value));
    };
    result.subscribe = (subscriber) => subscribers.push(subscriber);
    return result;
}

function createPage() {
    let listener;
    const context = {
        homeTeamID: observable(0),
        awayTeamID: observable(0),
        gameStarted: observable(false),
        simHistory: observable([]),
        playoffView: observable(null),
        ko: { applyBindings() {} },
        UTILITIES: { initHorizontalScroller() {} },
        $: (ready) => ready(),
        window: {
            addEventListener(type, callback) {
                assert.equal(type, 'beforeunload');
                assert.equal(listener, undefined);
                listener = callback;
            },
            removeEventListener(type, callback) {
                assert.equal(type, 'beforeunload');
                assert.equal(listener, callback);
                listener = undefined;
            }
        }
    };
    vm.runInNewContext(source, context);
    return { context, listener: () => listener };
}

test('warns before leaving once a team is selected and stops after data is reset', () => {
    const page = createPage();
    assert.equal(page.listener(), undefined);
    page.context.homeTeamID(1);
    page.context.awayTeamID(2);
    const event = { preventDefault() { this.prevented = true; }, returnValue: true };
    page.listener()(event);
    assert.equal(event.prevented, true);
    assert.equal(event.returnValue, '');
    page.context.homeTeamID(0);
    assert.ok(page.listener());
    page.context.awayTeamID(0);
    assert.equal(page.listener(), undefined);
});

test('warns while a playoff season is in memory', () => {
    const page = createPage();
    page.context.playoffView({});
    assert.ok(page.listener());
    page.context.playoffView(null);
    assert.equal(page.listener(), undefined);
});

test('retains the warning for game or simulation data independently of team selection', () => {
    const page = createPage();
    page.context.gameStarted(true);
    page.context.simHistory([{}]);
    page.context.gameStarted(false);
    assert.ok(page.listener());
    page.context.simHistory([]);
    assert.equal(page.listener(), undefined);
});
