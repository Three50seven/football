(function ($) {
    var self = this;
    
    //GENERAL GAME VARIABLES:
    self.gameStarted = ko.observable(false); //flag, when true, indicates all game setup is complete (e.g. teams selected, etc.)    
    self.currentDown = ko.observable(1);    
    self.playCountForPossession = ko.observable(1); 
    self.gameSimulated = ko.observable(false);
    self.completedGameAddedToHistory = ko.observable(false);
    self.pointAttemptTeamId = 0;
    
    //GENERAL GAME FUNCTIONS:
    self.teamsPicked = ko.computed(function () {
        let picked = false;
        if (homeTeamID() && awayTeamID() && homeTeamID() > 0 && awayTeamID() > 0) {
            picked = true;
        }
        self.ChooseCoinSide();
        return picked;
    });
    self.shouldShowCoinToss = ko.computed(function () {
        // Show coin toss if teams are picked and no regular game coin toss yet
        if (self.teamsPicked() && !self.coinTossValue()) {
            return true;
        }
        // Show coin toss if in overtime and no overtime coin toss recorded yet
        if (self.isOvertimeGame && self.isOvertimeGame() && self.coinTossValue() === 0 && self.homeTeamOTPossessions() === 0 && self.awayTeamOTPossessions() === 0) {
            return true;
        }
        return false;
    });
    self.SelectTeam = function (teamSelected) {
        let teamIdSelected = teamSelected && parseInt(teamSelected.teamId, 10);

        if (!Number.isInteger(teamIdSelected))
            return;

        if (teamIdSelected === self.homeTeamID()) {
            self.ShowGameAlert('The away team must be different than the home team.  Please select a different team.', {
                title: 'Same Team Selected',
                tone: 'warning'
            });
        }
        else {
            self.ClearCoinColors();

            //console.log('Team Selected %s.', typeof teamIdSelected);

            if (typeof teamIdSelected === 'number') {

                //console.log('Team Selected %s.', teamIdSelected);

                if (!self.homeTeamID())
                    self.homeTeamID(teamIdSelected);
                else
                    self.awayTeamID(teamIdSelected);
            }
        }
    };
    self.SelectTeamOnKeyDown = function (teamSelected, event) {
        if (event.key !== 'Enter' && event.key !== ' ')
            return true;

        event.preventDefault();
        self.SelectTeam(teamSelected);
        return false;
    };
    self.StartGame = function () {
        //Mark OT coin toss as selected if in overtime
        if (typeof self.isOvertimeGame === 'function' && self.isOvertimeGame() && 
            typeof self.otCoinTossSelected === 'function') {
            self.otCoinTossSelected(true);
        }
        
        self.periodKickoffReceivingTeam = self.teamReceivingInitialKickoff();
        self.currentTeamWithBall(self.teamReceivingInitialKickoff());
        self.pointAttemptAfterTouchDown(false);
        self.SetupField();
        self.isKickoff(true);
        self.SetupKickoff();
        self.gameStarted(true);
        
        // Only initialize box score for new games, not for overtime
        if (!self.isOvertimeGame || !self.isOvertimeGame()) {
            self.InitializeBoxScore();
        }
        
        self.InitializeGameStats();
        self.RecordCoinTossHistory();
        self.StartPlayClock(MODULES.Constants.PLAY_CLOCK_NORMAL); //offense has 40 seconds to snap the first play
    };
    self.ResetGameMetrics = function () {
        self.ResetField();
        self.StopCounter();
        self.StopPlayClock();
        self.StopKickoffSliders();
        self.gameStarted(false);
        self.isGamePaused(false);
        //drop any alert still on screen or queued, so a stale quarter/game-over message can
        //never pop up over the new coin toss
        self.ClearGameAlerts();
        self.wasGameClockRunningBeforePause = false;
        self.wasPlayClockRunningBeforePause = false;
        self.gameOver(false);
        self.currentQuarter(1);
        self.initialTime(MODULES.Constants.MAX_TIME_OF_QUARTER); //overtime changes the period length
        self.elapsedTime(0);
        self.elapsedTimeAtLastPlay = 0;
        self.playClockRemaining(MODULES.Constants.PLAY_CLOCK_NORMAL);
        self.quarterEndPendingAfterTry = false;
        self.twoMinuteWarningPending = false;
        self.twoMinuteWarningDoneForHalf = false;
        self.quarterEndPendingAfterPlay = false;
        self.deferPeriodAlerts = false;
        self.currentDown(1);
        self.playCountForPossession(1);
        self.timeOfPossession(0);
        self.currentTeamWithBall(0);
        self.pointAttemptTeamId = 0;
        self.ballSpotStart(0);
        self.yardsTraveled(0);
        self.yardsToFirst(10);
        self.homeTeamScore(0);
        self.awayTeamScore(0);
        self.homeTeamTimeOuts(3);
        self.awayTeamTimeOuts(3);
        self.gameBoxScore([]);
        self.gamePlayStats([]);
        self.teamPlayHistory([]);
        self.pointAttemptAfterTouchDown(false);
        self.showKickoffControls(true);
        self.isKickoff(false);
        self.isSafety(false);
        self.isPunt(false);
        self.isFieldGoal(false);
        self.isExtraPointKick(false);
        self.isTwoPointConversion(false);
        self.isBeginningOfHalf = true;
        self.lastTimeoutTeam(0);
        self.consecutiveDelayOfGamePenalties(0);
        self.completedGameAddedToHistory(false);
        //OVERTIME RESET
        self.isOvertimeGame(false);
        self.isPlayoffOvertimeGame(false);
        self.homeTeamOTPossessions(0);
        self.awayTeamOTPossessions(0);
        self.defensiveScoredInOT(false);
        self.suddenDeathActive(false);
        self.otPlayoffPeriodPairCount(0);
        self.otLastPossessionTeamId(0);
        self.otFirstKickoffInProgress(true);
    };
    self.ResetGameForCoinToss = function () {
        self.ResetGameMetrics();
        self.gameSimulated(false);
        clearTimeout(self.coinTossTimerId);
        self.coinTossAnimating(false); //a reset can interrupt a toss still in the air
        $('input[name=selectCoinSide]').prop('disabled', false);
        self.coinTossValue(0);
        self.coinTossWinner(0);
        self.coinTossLoser(0);
        self.coinTossWinningOption('receive');
        self.teamReceivingInitialKickoff(0);
        self.periodKickoffReceivingTeam = 0;
        $('#coin').removeClass('heads tails');
        self.ChooseCoinSide();
        $('#coin').off('click').on('click', self.TossCoin);
    };
    self.ResetTeams = function () {
        self.ClearCoinColors();
        self.homeTeamID(0);
        self.awayTeamID(0);
        self.simHistory([]);
        self.ResetGameForCoinToss();
        console.log('TEAMS RESET');
    };
    self.CloseSpecialTeamsMenu = function () {
        $('#specialTeamsMenu').removeClass(MODULES.Constants.SHOW_SPECIAL_TEAMS_CLASS);
    };
    self.ShowHideSpecialTeamsMenu = function () {
        //show/hide special teams menu depending on down
        if (self.currentDown() === 4 && !self.isTwoPointConversion()) {
            $('#specialTeamsMenu').addClass(MODULES.Constants.SHOW_SPECIAL_TEAMS_CLASS);
        }
        else {
            $('#specialTeamsMenu').removeClass(MODULES.Constants.SHOW_SPECIAL_TEAMS_CLASS);
        }
    };    
})(jQuery);