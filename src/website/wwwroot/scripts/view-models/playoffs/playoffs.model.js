(function ($) {
    var self = this;
    const ROUND_TITLES = { wildCard: 'Wild Card', divisional: 'Divisional', championship: 'Conference Championship', superBowl: 'Super Bowl' };
    const HISTORY_KEY = 'footballPlayoffHistory';
    const CURRENT_YEAR = String(new Date().getFullYear());
    var bracket = null;

    self.showPlayoffs = ko.observable(false);
    self.playoffView = ko.observable(null); //display snapshot, rebuilt after every result
    self.playoffYears = ko.observableArray([CURRENT_YEAR]);
    self.selectedPlayoffYear = ko.observable(CURRENT_YEAR);
    self.canEditSelectedPlayoffYear = ko.observable(true);
    self.activePlayoffGame = ko.observable(null); //bracket game currently on the game screen
    self.isPlayoffGame = ko.computed(function () {
        return self.activePlayoffGame() !== null;
    });
    self.activePlayoffTitle = ko.computed(function () {
        let game = self.activePlayoffGame();
        if (!game)
            return '';

        return (game.conference ? game.conference + ' ' : '') + ROUND_TITLES[game.round] +
            (game.neutralSite ? ' (neutral site)' : '');
    });

    function formatRecord(record) {
        return record.wins + '-' + record.losses + '-' + record.ties;
    }

    function formatRecordPercentages(record) {
        let played = record.wins + record.losses + record.ties;
        if (!played)
            return '0.0% / 0.0% / 0.0%';

        return [
            record.wins / played,
            record.losses / played,
            record.ties / played
        ].map(value => (value * 100).toFixed(1) + '%').join(' / ');
    }

    function showHistoryError(message) {
        self.ShowGameAlert(message, { title: 'Playoff History', tone: 'warning' });
    }

    function readHistory() {
        try {
            let value = window.localStorage.getItem(HISTORY_KEY);
            if (value === null)
                return {};

            let history = JSON.parse(value);
            if (!history || typeof history !== 'object' || Array.isArray(history))
                throw new Error('Invalid playoff history data');
            return history;
        } catch (error) {
            showHistoryError('Unable to read playoff history from this browser.');
            return null;
        }
    }

    function saveBracket() {
        let history = readHistory();
        if (!history)
            return false;

        history[bracket.year] = bracket;
        try {
            window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
            return true;
        } catch (error) {
            showHistoryError('Unable to save playoff history. Check this browser\'s storage settings.');
            return false;
        }
    }

    function updateAvailableYears(history) {
        let years = Object.keys(history)
            .filter(year => /^\d{4}$/.test(year))
            .sort((a, b) => Number(b) - Number(a));
        if (!years.includes(CURRENT_YEAR))
            years.unshift(CURRENT_YEAR);
        self.playoffYears(years);
    }

    function sideView(teamId, seed, score, winner) {
        let team = HELPERS.getTeamInfo(teamId);
        return {
            seed: seed,
            name: team.teamCityAndName(),
            image: team.teamImage(),
            record: formatRecord(bracket.season.teams[teamId].overall),
            score: score === null ? '' : score,
            isWinner: !!winner && winner.teamId === teamId
        };
    }

    function gameView(game) {
        let winner = playoffs.winnerOf(game);
        return {
            id: game.id,
            decided: winner !== null,
            sides: [
                sideView(game.awayId, game.awaySeed, game.awayScore, winner),
                sideView(game.homeId, game.homeSeed, game.homeScore, winner)
            ]
        };
    }

    function standingsView(conference) {
        let season = bracket.season;
        return season.conferences[conference].standings.map(function (teamId, index) {
            let record = season.teams[teamId];
            let team = HELPERS.getTeamInfo(teamId);
            return {
                seed: index < 7 ? index + 1 : '',
                name: team.teamCityAndName(),
                image: team.teamImage(),
                division: team.division,
                record: formatRecord(record.overall),
                overallPercentages: formatRecordPercentages(record.overall),
                pointsFor: record.pointsFor,
                pointsAgainst: record.pointsAgainst,
                pointDifferential: record.pointsFor - record.pointsAgainst,
                divisionRecord: formatRecord(record.divisionRecord),
                divisionPercentages: formatRecordPercentages(record.divisionRecord),
                conferenceRecord: formatRecord(record.conferenceRecord),
                interConferenceRecord: formatRecord(record.interConferenceRecord)
            };
        });
    }

    function refresh() {
        let champion = playoffs.winnerOf(bracket.superBowl);

        self.playoffView({
            year: bracket.year,
            champion: champion ? sideView(champion.teamId, champion.seed, null, champion) : null,
            hasPendingGames: playoffs.pendingGames(bracket).length > 0,
            superBowl: bracket.superBowl ? [gameView(bracket.superBowl)] : [],
            conferences: playoffs.CONFERENCES.map(function (conference) {
                return {
                    name: conference,
                    rounds: playoffs.ROUNDS.map(function (round) {
                        return { title: ROUND_TITLES[round], games: bracket[conference][round].map(gameView) };
                    }),
                    standings: standingsView(conference)
                };
            })
        });
    }

    function findPendingGame(gameId) {
        return playoffs.pendingGames(bracket).find(game => game.id === gameId);
    }

    function simulate(game) {
        let score = sim.breakTie(sim.simScore(game.neutralSite ? 0 : undefined));
        playoffs.recordResult(bracket, game.id, score.homeTeam.total, score.awayTeam.total);
    }

    function loadPlayoffYear(year) {
        let history = readHistory();
        if (!history)
            return;

        updateAvailableYears(history);
        self.selectedPlayoffYear(year);
        self.canEditSelectedPlayoffYear(year === CURRENT_YEAR);
        bracket = history[year] || null;
        if (!bracket && year === CURRENT_YEAR) {
            bracket = playoffs.createBracket(playoffs.generateSeason(MODULES.GameVariables.Teams));
            bracket.year = year;
            saveBracket();
        } else if (!bracket) {
            showHistoryError('No saved playoff season was found for ' + year + '.');
            return;
        }

        clearGameScreen();
        refresh();
    }

    function clearGameScreen() {
        self.activePlayoffGame(null);
        self.ResetTeams();
    }

    self.NewPlayoffSeason = function () {
        if (!self.canEditSelectedPlayoffYear()) {
            showHistoryError('Previous seasons are read-only.');
            return;
        }
        bracket = playoffs.createBracket(playoffs.generateSeason(MODULES.GameVariables.Teams));
        bracket.year = CURRENT_YEAR;
        self.selectedPlayoffYear(CURRENT_YEAR);
        refresh();
        saveBracket();
    };
    self.LoadPlayoffYear = function (viewModel, event) {
        let year = event && event.target ? event.target.value : self.selectedPlayoffYear();
        loadPlayoffYear(String(year));
    };
    self.OpenPlayoffs = function () {
        let history = readHistory();
        if (!history)
            return;

        updateAvailableYears(history);
        let year = self.selectedPlayoffYear();
        if (!history[year] && year !== CURRENT_YEAR)
            year = CURRENT_YEAR;
        loadPlayoffYear(year);
        self.showPlayoffs(true);
    };
    self.ClosePlayoffs = function () {
        self.showPlayoffs(false);
    };
    self.PlayPlayoffGame = function (matchup) {
        if (!self.canEditSelectedPlayoffYear())
            return;

        let game = findPendingGame(matchup.id);
        if (!game)
            return;

        clearGameScreen();
        self.activePlayoffGame(game);
        self.homeTeamID(game.homeId);
        self.awayTeamID(game.awayId);
        self.showPlayoffs(false);
    };
    self.SimPlayoffGame = function (matchup) {
        if (!self.canEditSelectedPlayoffYear())
            return;

        let game = findPendingGame(matchup.id);
        if (!game)
            return;

        simulate(game);
        refresh();
        saveBracket();
    };
    self.SimPlayoffRound = function () {
        if (!self.canEditSelectedPlayoffYear())
            return;

        playoffs.pendingGames(bracket).forEach(simulate);
        refresh();
        saveBracket();
    };
    self.SimAllPlayoffs = function () {
        if (!self.canEditSelectedPlayoffYear())
            return;

        while (playoffs.pendingGames(bracket).length)
            playoffs.pendingGames(bracket).forEach(simulate);
        refresh();
        saveBracket();
    };
    //called whenever a game finishes on the game screen; does nothing outside of a playoff matchup
    self.RecordPlayoffResult = function (homeScore, awayScore) {
        let game = self.activePlayoffGame();
        if (game && playoffs.recordResult(bracket, game.id, homeScore, awayScore)) {
            refresh();
            saveBracket();
        }
    };
    //a simulated finish skips the game screen and goes straight back to the bracket
    self.CompletePlayoffGame = function (homeScore, awayScore) {
        let message = 'Final Score: ' + self.homeTeamInfo().teamName() + ' ' + homeScore +
            ' - ' + self.awayTeamInfo().teamName() + ' ' + awayScore;

        self.RecordPlayoffResult(homeScore, awayScore);
        self.OpenPlayoffs();
        self.ShowGameAlert(message, { title: 'Game Over', tone: 'final' });
    };
})(jQuery);
