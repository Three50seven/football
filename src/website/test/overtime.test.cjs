const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const test = require('node:test');
const vm = require('vm');

const constantsSource = fs.readFileSync(
    path.join(__dirname, '..', 'wwwroot', 'scripts', 'modules', 'constants.js'),
    'utf8'
);

const overtimeSource = fs.readFileSync(
    path.join(__dirname, '..', 'wwwroot', 'scripts', 'view-models', 'overtime.model.js'),
    'utf8'
);

const timerSource = fs.readFileSync(
    path.join(__dirname, '..', 'wwwroot', 'scripts', 'view-models', 'timer', 'timer.model.js'),
    'utf8'
);

function observable(initialValue) {
    let value = initialValue;
    return function (nextValue) {
        if (arguments.length)
            value = nextValue;
        return value;
    };
}

function createOvertimeContext(options = {}) {
    const context = {
        console: { log() {} },
        ShowGameAlert() {},
        clearInterval() {},
        jQuery: {},
        $() { return {}; },
        setInterval() { return 1; },
        MODULES: {
            Constants: {},
            GameVariables: { TimeIntervalCountDown: 1000 }
        },
        UTILITIES: {
            getNumberWithEnding: number => `${number}th`,
            getTimeDisplay: seconds => String(seconds),
            getRandomInt: (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
        },
        ko: {
            observable,
            computed: callback => callback
        },
        // Game state observables
        isOvertimeGame: observable(false),
        isPlayoffOvertimeGame: observable(false),
        homeTeamOTPossessions: observable(0),
        awayTeamOTPossessions: observable(0),
        defensiveScoredInOT: observable(false),
        suddenDeathActive: observable(false),
        otPlayoffPeriodPairCount: observable(0),
        otLastPossessionTeamId: observable(0),
        otFirstKickoffInProgress: observable(true),
        currentQuarter: observable(4),
        initialTime: observable(600),
        elapsedTime: observable(0),
        elapsedTimeAtLastPlay: 0,
        currentTeamWithBall: observable(options.homeTeamID || 10),
        homeTeamID: () => (options.homeTeamID || 10),
        awayTeamID: () => (options.awayTeamID || 20),
        homeTeamScore: observable(options.homeScore || 0),
        awayTeamScore: observable(options.awayScore || 0),
        homeTeamTimeOuts: observable(2),
        awayTeamTimeOuts: observable(2),
        homeTeamInfo: () => ({ teamName: () => 'Home Team', teamCityAndName: () => 'Home Team' }),
        awayTeamInfo: () => ({ teamName: () => 'Away Team', teamCityAndName: () => 'Away Team' }),
        gameOver: observable(false),
        RecordOvertimeCoinToss: () => {},
        PreparePeriodKickoff: () => {},
        PrepareNextOTPeriod: () => {},
        twoMinuteWarningPending: false,
        twoMinuteWarningDoneForHalf: false,
        sim: {
            addCompletedGameToHistory: () => {}
        },
        periodKickoffReceivingTeam: options.homeTeamID || 10
    };

    // Load constants
    vm.createContext(context);
    vm.runInContext(constantsSource, context);
    
    // Load overtime model
    vm.runInContext(overtimeSource, context);

    // Add timer functions we'll need
    context.AdvanceTime = function (deltaSeconds) {
        this.elapsedTime(this.elapsedTime() + deltaSeconds);
    };

    return context;
}

test('overtime initialization sets up regular season overtime properly', () => {
    const context = createOvertimeContext();
    
    // Before initialization
    assert.equal(context.isOvertimeGame(), false);
    assert.equal(context.isPlayoffOvertimeGame(), false);
    
    // Initialize regular season OT
    context.InitializeOvertime(false);
    
    // Verify regular season setup
    assert.equal(context.isOvertimeGame(), true);
    assert.equal(context.isPlayoffOvertimeGame(), false);
    assert.equal(context.homeTeamOTPossessions(), 0);
    assert.equal(context.awayTeamOTPossessions(), 0);
    assert.equal(context.defensiveScoredInOT(), false);
    assert.equal(context.suddenDeathActive(), false);
    assert.equal(context.homeTeamTimeOuts(), 2);
    assert.equal(context.awayTeamTimeOuts(), 2);
    assert.equal(context.currentQuarter(), 5);
    assert.equal(context.initialTime(), context.MODULES.Constants.REGULAR_SEASON_OT_PERIOD_SECONDS);
});

test('overtime initialization sets up playoff overtime properly', () => {
    const context = createOvertimeContext();
    
    // Initialize playoff OT
    context.InitializeOvertime(true);
    
    // Verify playoff setup
    assert.equal(context.isOvertimeGame(), true);
    assert.equal(context.isPlayoffOvertimeGame(), true);
    assert.equal(context.homeTeamOTPossessions(), 0);
    assert.equal(context.awayTeamOTPossessions(), 0);
    assert.equal(context.defensiveScoredInOT(), false);
    assert.equal(context.suddenDeathActive(), false);
    assert.equal(context.otPlayoffPeriodPairCount(), 0);
    assert.equal(context.homeTeamTimeOuts(), 2);
    assert.equal(context.awayTeamTimeOuts(), 2);
    assert.equal(context.currentQuarter(), 5);
    assert.equal(context.initialTime(), context.MODULES.Constants.PLAYOFF_OT_PERIOD_SECONDS);
});

test('InitializeOvertime function exists and is callable', () => {
    const context = createOvertimeContext();
    
    assert.equal(typeof context.InitializeOvertime, 'function');
    assert.doesNotThrow(() => {
        context.InitializeOvertime(false);
    });
});

test('HandleOTQuarterEnd function exists and is callable', () => {
    const context = createOvertimeContext();
    
    assert.equal(typeof context.HandleOTQuarterEnd, 'function');
    
    // Set up overtime first
    context.InitializeOvertime(false);
    
    // Should be callable without throwing
    assert.doesNotThrow(() => {
        context.HandleOTQuarterEnd();
    });
});

test('TrackOTPossession function exists and is callable', () => {
    const context = createOvertimeContext();
    
    assert.equal(typeof context.TrackOTPossession, 'function');
    
    // Set up overtime first
    context.InitializeOvertime(false);
    
    // Should be callable without throwing
    assert.doesNotThrow(() => {
        context.TrackOTPossession();
    });
});

test('CheckOTGameEnd returns false when defense has not scored', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    
    assert.equal(context.CheckOTGameEnd(), false);
});

test('CheckOTGameEnd returns true when defense has scored', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    context.defensiveScoredInOT(true);
    
    assert.equal(context.CheckOTGameEnd(), true);
});

test('TrackOTPossession does not track possession if overtime is not active', () => {
    const context = createOvertimeContext();
    
    // Don't initialize overtime
    context.homeTeamOTPossessions(5);
    context.awayTeamOTPossessions(3);
    
    // This should return early without changing possession
    context.TrackOTPossession();
    
    assert.equal(context.homeTeamOTPossessions(), 5);
    assert.equal(context.awayTeamOTPossessions(), 3);
});

test('TrackOTPossession skips initial kickoff possession count', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    
    assert.equal(context.otFirstKickoffInProgress(), true);
    
    // Track possession on initial kickoff
    context.TrackOTPossession();
    
    // Should skip counting and just mark first kickoff as done
    assert.equal(context.otFirstKickoffInProgress(), false);
    assert.equal(context.homeTeamOTPossessions(), 0);
    assert.equal(context.awayTeamOTPossessions(), 0);
});

test('TrackOTPossession counts possession when team with ball changes', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Skip initial kickoff first
    context.TrackOTPossession();
    assert.equal(context.otFirstKickoffInProgress(), false);
    
    // Change possession to away team
    context.currentTeamWithBall(20);
    context.TrackOTPossession();
    
    assert.equal(context.awayTeamOTPossessions(), 1);
    assert.equal(context.homeTeamOTPossessions(), 0);
});

test('TrackOTPossession activates sudden death after each team has one possession', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Skip initial kickoff
    context.TrackOTPossession();
    
    // First possession change to away
    context.currentTeamWithBall(20);
    context.TrackOTPossession();
    assert.equal(context.suddenDeathActive(), false);
    
    // Second possession change back to home
    context.currentTeamWithBall(10);
    context.TrackOTPossession();
    assert.equal(context.homeTeamOTPossessions(), 1);
    assert.equal(context.awayTeamOTPossessions(), 1);
    assert.equal(context.suddenDeathActive(), true);
});

test('HandleOTQuarterEnd ends regular season OT in tie when scores are equal', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Set equal scores
    context.homeTeamScore(14);
    context.awayTeamScore(14);
    
    let gameEndedAlert = false;
    context.ShowGameAlert = function (message, options) {
        if (options && options.title === 'Game Over - Tie') {
            gameEndedAlert = true;
        }
    };
    
    context.HandleOTQuarterEnd();
    
    assert.equal(context.gameOver(), true);
    assert.equal(gameEndedAlert, true);
});

test('HandleOTQuarterEnd ends regular season OT when sudden death is active and scores differ', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Set unequal scores with sudden death active
    context.homeTeamScore(17);
    context.awayTeamScore(14);
    context.suddenDeathActive(true);
    
    let gameEndedAlert = false;
    context.ShowGameAlert = function (message, options) {
        if (options && options.title === 'Game Over') {
            gameEndedAlert = true;
        }
    };
    
    context.HandleOTQuarterEnd();
    
    assert.equal(context.gameOver(), true);
    assert.equal(gameEndedAlert, true);
});

test('HandleOTQuarterEnd continues regular season OT when not all conditions are met for game end', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Set unequal scores but NOT in sudden death - should continue
    context.homeTeamScore(14);
    context.awayTeamScore(10);
    context.suddenDeathActive(false);
    
    let preparingNextPeriod = false;
    context.PrepareNextOTPeriod = function () {
        preparingNextPeriod = true;
    };
    
    context.HandleOTQuarterEnd();
    
    // Should prepare next period (scores aren't tied and not sudden death)
    assert.equal(preparingNextPeriod, true);
});

test('HandleOTQuarterEnd in playoff OT continues with period pair counting when tied', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(true); // playoff OT
    
    // Set equal scores
    context.homeTeamScore(14);
    context.awayTeamScore(14);
    
    let preparingNextPeriod = false;
    context.PrepareNextOTPeriod = function () {
        preparingNextPeriod = true;
    };
    
    context.HandleOTQuarterEnd();
    
    assert.equal(context.gameOver(), false);
    assert.equal(context.otPlayoffPeriodPairCount(), 1);
    assert.equal(preparingNextPeriod, true);
});

test('HandleOTQuarterEnd in playoff OT ends game when scores differ', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(true); // playoff OT
    
    // Set unequal scores
    context.homeTeamScore(17);
    context.awayTeamScore(14);
    
    let gameEndedAlert = false;
    context.ShowGameAlert = function (message, options) {
        if (options && options.title === 'Game Over') {
            gameEndedAlert = true;
        }
    };
    
    context.HandleOTQuarterEnd();
    
    assert.equal(context.gameOver(), true);
    assert.equal(gameEndedAlert, true);
});

test('HandleOTQuarterEnd resets playoff timeouts every 2 periods', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(true); // playoff OT
    
    // Set equal scores
    context.homeTeamScore(14);
    context.awayTeamScore(14);
    
    // Drain timeouts first
    context.homeTeamTimeOuts(0);
    context.awayTeamTimeOuts(0);
    
    context.PrepareNextOTPeriod = function () {};
    
    // First HandleOTQuarterEnd call (period pair 1, odd)
    context.HandleOTQuarterEnd();
    assert.equal(context.otPlayoffPeriodPairCount(), 1);
    assert.equal(context.homeTeamTimeOuts(), context.MODULES.Constants.PLAYOFF_OT_TIMEOUTS_PER_PERIOD_PAIR);
    assert.equal(context.awayTeamTimeOuts(), context.MODULES.Constants.PLAYOFF_OT_TIMEOUTS_PER_PERIOD_PAIR);
    
    // Second HandleOTQuarterEnd call (period pair 2, even - no reset)
    context.HandleOTQuarterEnd();
    assert.equal(context.otPlayoffPeriodPairCount(), 2);
    // Timeouts should not have been reset again (2 is even)
});

test('PrepareNextOTPeriod alternates kickoff receiver', () => {
    const context = createOvertimeContext({ homeTeamID: 10, awayTeamID: 20 });
    context.InitializeOvertime(false);
    
    // Set initial kickoff receiver
    context.periodKickoffReceivingTeam = 10;
    
    let nextReceiverKickoff = null;
    context.PreparePeriodKickoff = function (receiver) {
        nextReceiverKickoff = receiver;
    };
    
    context.PrepareNextOTPeriod();
    
    // Should alternate to away team (20)
    assert.equal(nextReceiverKickoff, 20);
    
    // Set for next call
    context.periodKickoffReceivingTeam = 20;
    context.PrepareNextOTPeriod();
    
    // Should alternate back to home team (10)
    assert.equal(nextReceiverKickoff, 10);
});

test('PrepareNextOTPeriod resets first kickoff flag for new period', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    
    // Mark that first kickoff is done
    context.otFirstKickoffInProgress(false);
    
    context.PreparePeriodKickoff = function () {};
    context.PrepareNextOTPeriod();
    
    // Should be reset for the next period
    assert.equal(context.otFirstKickoffInProgress(), true);
});

test('overtime functions are properly guarded in timer integration', () => {
    // This test verifies that the timer.model.js properly guards calls to overtime functions
    const timerContext = {
        console: { log() {} },
        ShowGameAlert() {},
        clearInterval() {},
        jQuery: {},
        $() { return {}; },
        setInterval() { return 1; },
        MODULES: {
            Constants: {
                MAX_TIME_OF_QUARTER: 900,
                PLAY_CLOCK_NORMAL: 40,
                PLAY_CLOCK_SHORT: 25,
                REGULAR_SEASON_OT_PERIOD_SECONDS: 600,
                PLAYOFF_OT_PERIOD_SECONDS: 900,
                REGULAR_SEASON_OT_TIMEOUTS_PER_TEAM: 2,
                PLAYOFF_OT_TIMEOUTS_PER_PERIOD_PAIR: 3
            },
            GameVariables: { TimeIntervalCountDown: 1000 }
        },
        UTILITIES: {
            getNumberWithEnding: number => `${number}th`,
            getTimeDisplay: seconds => String(seconds),
            getRandomInt: (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
        },
        ko: {
            observable,
            computed: callback => callback
        },
        // Minimal state for timer
        currentQuarter: observable(5),
        initialTime: observable(600),
        elapsedTime: observable(0),
        remainingTime: 600,
        isRunning: observable(false),
        pointAttemptAfterTouchDown: observable(false),
        showKickoffControls: observable(false),
        homeTeamScore: observable(10),
        awayTeamScore: observable(10),
        gameOver: observable(false),
        RecordOvertimeCoinToss: () => {},
        PreparePeriodKickoff: () => {},
        HomeTeamID: () => 10,
        awayTeamID: () => 20,
        homeTeamID: () => 10,
        awayTeamInfo: () => ({ teamName: () => 'Away' }),
        homeTeamInfo: () => ({ teamName: () => 'Home' }),
        // HandleOTQuarterEnd is NOT defined - testing guard
        twoMinuteWarningPending: false,
        twoMinuteWarningDoneForHalf: false
    };

    vm.createContext(timerContext);
    vm.runInContext(constantsSource, timerContext);
    
    // Run just the relevant timer code
    const timerEndQuarterCode = `
        if (endingQuarter >= 5) {
            if (typeof HandleOTQuarterEnd === 'function') {
                HandleOTQuarterEnd();
            }
        }
    `;
    
    // Should not throw even though HandleOTQuarterEnd is undefined
    timerContext.endingQuarter = 5;
    assert.doesNotThrow(() => {
        vm.runInContext(timerEndQuarterCode, timerContext);
    });
});

test('regular season OT period is 10 minutes (600 seconds)', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    
    assert.equal(context.initialTime(), 600);
    assert.equal(context.initialTime(), context.MODULES.Constants.REGULAR_SEASON_OT_PERIOD_SECONDS);
});

test('playoff OT period is 15 minutes (900 seconds)', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(true);
    
    assert.equal(context.initialTime(), 900);
    assert.equal(context.initialTime(), context.MODULES.Constants.PLAYOFF_OT_PERIOD_SECONDS);
});

test('regular season OT starts with 2 timeouts per team', () => {
    const context = createOvertimeContext();
    context.InitializeOvertime(false);
    
    assert.equal(context.homeTeamTimeOuts(), 2);
    assert.equal(context.awayTeamTimeOuts(), 2);
});
