(function ($) {
    var self = this;
    const ROUND_TITLES = { wildCard: 'Wild Card', divisional: 'Divisional', championship: 'Conference Championship', superBowl: 'Super Bowl' };
    const HISTORY_KEY = 'footballPlayoffHistory';
    const HISTORY_VERSION = 1;
    const CURRENT_YEAR = String(new Date().getFullYear());
    var bracket = null;
    var pendingImport = null;

    self.showPlayoffs = ko.observable(false);
    self.playoffView = ko.observable(null); //display snapshot, rebuilt after every result
    self.adminOpen = ko.observable(false);
    self.adminImportRequested = ko.observable(false);
    self.adminResetRequested = ko.observable(false);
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

    function canEditYear(year) {
        return Number(year) >= Number(CURRENT_YEAR);
    }

    function showHistoryError(message) {
        self.ShowGameAlert(message, { title: 'Playoff History', tone: 'warning' });
    }

    function showHistoryNotice(message) {
        self.ShowGameAlert(message, { title: 'Playoff History', tone: 'info' });
    }

    function readHistory() {
        try {
            let value = window.localStorage.getItem(HISTORY_KEY);
            if (value === null)
                return {};

            let data = JSON.parse(value);
            if (!data || typeof data !== 'object' || Array.isArray(data))
                throw new Error('Invalid playoff history data');
            if (data.version !== undefined) {
                if (data.version !== HISTORY_VERSION || !data.seasons ||
                    typeof data.seasons !== 'object' || Array.isArray(data.seasons))
                    throw new Error('Unsupported playoff history data');
                return data.seasons;
            }

            return data;
        } catch (error) {
            showHistoryError('Unable to read playoff history from this browser.');
            return null;
        }
    }

    function saveHistory(history) {
        try {
            window.localStorage.setItem(HISTORY_KEY, JSON.stringify({
                version: HISTORY_VERSION,
                seasons: history
            }));
            return true;
        } catch (error) {
            showHistoryError('Unable to save playoff history. Check this browser\'s storage settings.');
            return false;
        }
    }

    function saveBracket() {
        let history = readHistory();
        if (!history)
            return false;

        history[bracket.year] = bracket;
        return saveHistory(history);
    }

    function isValidRecord(record) {
        return record && ['wins', 'losses', 'ties'].every(key =>
            Number.isInteger(record[key]) && record[key] >= 0);
    }

    function isValidGame(game) {
        if (!game)
            return false;

        let teamIds = MODULES.GameVariables.Teams.map(team => team.teamId);
        let scoreIsValid = (game.homeScore === null && game.awayScore === null) ||
            (Number.isFinite(game.homeScore) && Number.isFinite(game.awayScore));
        return teamIds.includes(game.homeId) && teamIds.includes(game.awayId) && scoreIsValid;
    }

    function isValidBracket(value, year) {
        if (!value || typeof value !== 'object' || String(value.year) !== year ||
            !value.season || !value.season.teams || !value.season.conferences ||
            !Array.isArray(value.season.games))
            return false;

        let teamIds = MODULES.GameVariables.Teams.map(team => team.teamId);
        let teams = value.season.teams;
        if (Object.keys(teams).length !== teamIds.length ||
            !Object.keys(teams).every(function (id) {
                let team = teams[id];
                return teamIds.includes(Number(id)) && team && String(team.teamId) === id &&
                    ['overall', 'divisionRecord', 'conferenceRecord', 'interConferenceRecord']
                        .every(key => isValidRecord(team[key])) &&
                    Number.isFinite(team.pointsFor) && Number.isFinite(team.pointsAgainst);
            }) || !value.season.games.every(isValidGame))
            return false;

        return playoffs.CONFERENCES.every(function (conference) {
            let rounds = value[conference];
            let standings = value.season.conferences[conference];
            return rounds && standings && Array.isArray(standings.standings) &&
                standings.standings.every(teamId => teamIds.includes(teamId)) &&
                Array.isArray(rounds.wildCard) && Array.isArray(rounds.divisional) &&
                Array.isArray(rounds.championship) &&
                rounds.wildCard.concat(rounds.divisional, rounds.championship).every(isValidGame) &&
                (value.superBowl === null || (value.superBowl && typeof value.superBowl === 'object'));
        });
    }

    function parseImport(data) {
        let parsed;
        try {
            parsed = JSON.parse(data);
        } catch (error) {
            showHistoryError('The selected file is not valid JSON.');
            return null;
        }

        if (!parsed || parsed.version !== HISTORY_VERSION || !parsed.seasons ||
            typeof parsed.seasons !== 'object' || Array.isArray(parsed.seasons)) {
            showHistoryError('The selected file must contain version ' + HISTORY_VERSION + ' playoff history.');
            return null;
        }

        let valid = Object.keys(parsed.seasons).every(year =>
            /^\d{4}$/.test(year) && isValidBracket(parsed.seasons[year], year));
        if (!valid) {
            showHistoryError('The selected file contains an invalid playoff season.');
            return null;
        }

        return parsed.seasons;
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
            canEdit: self.canEditSelectedPlayoffYear(),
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
                overallWinPercentage: playoffs.formatWinPercentage(record.overall),
                pointsFor: record.pointsFor,
                pointsAgainst: record.pointsAgainst,
                pointDifferential: record.pointsFor - record.pointsAgainst,
                divisionRecord: formatRecord(record.divisionRecord),
                divisionWinPercentage: playoffs.formatWinPercentage(record.divisionRecord),
                conferenceRecord: formatRecord(record.conferenceRecord),
                interConferenceRecord: formatRecord(record.interConferenceRecord)
            };
        });
    }

    function refresh() {
        let champion = playoffs.winnerOf(bracket.superBowl);

        self.playoffView({
            year: bracket.year,
            canEdit: self.canEditSelectedPlayoffYear(),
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

    function loadHistoryIntoPage(history) {
        updateAvailableYears(history);
        let availableYears = Object.keys(history).sort((a, b) => Number(b) - Number(a));
        let year = history[CURRENT_YEAR] ? CURRENT_YEAR : (availableYears[0] || CURRENT_YEAR);
        self.selectedPlayoffYear(year);
        self.canEditSelectedPlayoffYear(canEditYear(year));
        bracket = history[year] || null;
        clearGameScreen();
        if (bracket)
            refresh();
        else
            self.playoffView(null);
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
        self.canEditSelectedPlayoffYear(canEditYear(year));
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

        let nextYear = String(Number(self.selectedPlayoffYear()) + 1);
        let history = readHistory();
        if (!history)
            return;

        let isNewYear = !history[nextYear];
        bracket = history[nextYear] || playoffs.createBracket(playoffs.generateSeason(MODULES.GameVariables.Teams));
        if (isNewYear) {
            bracket.year = nextYear;
            history[nextYear] = bracket;
        }

        updateAvailableYears(history);
        self.selectedPlayoffYear(nextYear);
        self.canEditSelectedPlayoffYear(true);
        refresh();
        if (isNewYear)
            saveHistory(history);
    };
    self.LoadPlayoffYear = function (viewModel, event) {
        let year = event && event.target ? event.target.value : self.selectedPlayoffYear();
        loadPlayoffYear(String(year));
    };
    self.OpenAdmin = function () {
        pendingImport = null;
        self.adminImportRequested(false);
        self.adminResetRequested(false);
        self.adminOpen(true);
    };
    self.CloseAdmin = function () {
        pendingImport = null;
        self.adminOpen(false);
        self.adminImportRequested(false);
        self.adminResetRequested(false);
    };
    self.ExportPlayoffHistory = function () {
        let history = readHistory();
        if (!history)
            return;

        try {
            let file = new Blob([JSON.stringify({ version: HISTORY_VERSION, seasons: history }, null, 2)], {
                type: 'application/json'
            });
            let download = document.createElement('a');
            let url = URL.createObjectURL(file);
            download.href = url;
            download.download = 'football-playoff-history-v' + HISTORY_VERSION + '.json';
            download.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            showHistoryError('Unable to download playoff history from this browser.');
        }
    };
    self.ImportPlayoffHistory = function (data) {
        pendingImport = parseImport(data);
        if (!pendingImport)
            return;

        self.adminResetRequested(false);
        self.adminImportRequested(true);
    };
    self.ConfirmPlayoffHistoryImport = function () {
        if (!pendingImport || !saveHistory(pendingImport))
            return;

        let history = pendingImport;
        pendingImport = null;
        self.adminImportRequested(false);
        loadHistoryIntoPage(history);
        showHistoryNotice('Playoff history imported successfully.');
    };
    self.CancelPlayoffHistoryImport = function () {
        pendingImport = null;
        self.adminImportRequested(false);
    };
    self.UploadPlayoffHistory = function (viewModel, event) {
        let input = event && event.target;
        let file = input && input.files && input.files[0];
        if (!file)
            return;

        input.value = '';
        file.text().then(self.ImportPlayoffHistory).catch(function () {
            showHistoryError('Unable to read the selected playoff history file.');
        });
    };
    self.RequestPlayoffHistoryReset = function () {
        pendingImport = null;
        self.adminImportRequested(false);
        self.adminResetRequested(true);
    };
    self.CancelPlayoffHistoryReset = function () {
        self.adminResetRequested(false);
    };
    self.ResetPlayoffHistory = function () {
        try {
            window.localStorage.removeItem(HISTORY_KEY);
        } catch (error) {
            showHistoryError('Unable to reset playoff history in this browser.');
            return;
        }

        bracket = null;
        pendingImport = null;
        self.playoffYears([CURRENT_YEAR]);
        self.selectedPlayoffYear(CURRENT_YEAR);
        self.canEditSelectedPlayoffYear(true);
        self.playoffView(null);
        self.adminImportRequested(false);
        self.adminResetRequested(false);
        showHistoryNotice('Saved playoff history has been reset.');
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
