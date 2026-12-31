(function ($) {
    var self = this;

    //Quick test for overtime is simulate the first 3 quarters, and paste this into the browser console:
    //homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);

    //OVERTIME STATE VARIABLES
    self.isOvertimeGame = ko.observable(false); //true when game is in overtime
    self.isPlayoffOvertimeGame = ko.observable(false); //true when OT is using playoff rules
    self.homeTeamOTPossessions = ko.observable(0); //count of team possessions in OT
    self.awayTeamOTPossessions = ko.observable(0); //count of team possessions in OT
    self.defensiveScoredInOT = ko.observable(false); //true if defense scores (safety/INT/fumble return TD) in OT
    self.homeTeamScoredTDWithExtraInOT = ko.observable(false); //true if Home scored 7+ (TD+EP or TD+2pt) in OT
    self.awayTeamScoredTDWithExtraInOT = ko.observable(false); //true if Away scored 7+ (TD+EP or TD+2pt) in OT
    self.suddenDeathActive = ko.observable(false); //true when both teams have scored TD+EP/2pt, activating sudden death
    self.otPlayoffPeriodPairCount = ko.observable(0); //tracks pairs of OT periods for playoff timeout resets (3 TOs every 2 periods)
    self.otLastPossessionTeamId = ko.observable(0); //tracks which team last had possession to detect possession changes
    self.otFirstKickoffInProgress = ko.observable(true); //skip possession count on initial kickoff
    self.otCoinTossSelected = ko.observable(false); //true once user clicks "Start Overtime" and OT play begins

    //OVERTIME FUNCTIONS
    self.InitializeOvertime = function (isPlayoffGame) {
        self.isOvertimeGame(true);
        self.isPlayoffOvertimeGame(isPlayoffGame || false);
        
        //Reset coin toss for overtime if the function is available
        if (typeof self.ResetCoinTossForOvertime === 'function') {
            self.ResetCoinTossForOvertime();
        }
        
        //Set OT period length based on game type
        let otPeriodSeconds = isPlayoffGame 
            ? MODULES.Constants.PLAYOFF_OT_PERIOD_SECONDS
            : MODULES.Constants.REGULAR_SEASON_OT_PERIOD_SECONDS;
        
        //Set timeouts for OT (regular season gets 2, playoff gets 3 per period pair)
        self.homeTeamTimeOuts(MODULES.Constants.REGULAR_SEASON_OT_TIMEOUTS_PER_TEAM);
        self.awayTeamTimeOuts(MODULES.Constants.REGULAR_SEASON_OT_TIMEOUTS_PER_TEAM);
        
        //Reset possession tracking
        self.homeTeamOTPossessions(0);
        self.awayTeamOTPossessions(0);
        self.defensiveScoredInOT(false);
        self.homeTeamScoredTDWithExtraInOT(false);
        self.awayTeamScoredTDWithExtraInOT(false);
        self.suddenDeathActive(false);
        self.otPlayoffPeriodPairCount(0);
        self.otLastPossessionTeamId(0);
        self.otFirstKickoffInProgress(true);
        self.otCoinTossSelected(false);
        
        //Set the OT period time
        self.initialTime(otPeriodSeconds);
        self.elapsedTime(0);
        self.elapsedTimeAtLastPlay = 0;
        self.currentQuarter(5); //OT is considered quarter 5
        self.twoMinuteWarningPending = false;
        self.twoMinuteWarningDoneForHalf = false;
    };

    self.CheckOTGameEnd = function () {
        //Check if defense scored (this is set by playmaker when safety/INT-return/fumble-return TD occurs)
        if (self.defensiveScoredInOT()) {
            return true; //game over immediately
        }
        
        return false;
    };

    self.TrackOTPossession = function () {
        //Track possession changes in OT to count team possessions
        if (!self.isOvertimeGame())
            return;

        //Skip initial kickoff (before any possession change)
        if (self.otFirstKickoffInProgress()) {
            self.otFirstKickoffInProgress(false);
            self.otLastPossessionTeamId(self.currentTeamWithBall());
            return;
        }

        //Count a possession when the team with the ball changes
        if (self.currentTeamWithBall() !== self.otLastPossessionTeamId()) {
            if (self.currentTeamWithBall() === self.homeTeamID())
                self.homeTeamOTPossessions(self.homeTeamOTPossessions() + 1);
            else
                self.awayTeamOTPossessions(self.awayTeamOTPossessions() + 1);
            
            self.otLastPossessionTeamId(self.currentTeamWithBall());
            
            //Sudden death starts after each team has had one possession
            if (self.homeTeamOTPossessions() > 0 && self.awayTeamOTPossessions() > 0 && !self.suddenDeathActive()) {
                self.suddenDeathActive(true);
            }
        }
    };

    self.HandleOTQuarterEnd = function () {
        if (!self.isOvertimeGame())
            return;

        // Regular season OT ends in a tie if no one scores
        if (!self.isPlayoffOvertimeGame()) {
            if (self.homeTeamScore() === self.awayTeamScore()) {
                // Tied at end of regular season OT - game ends in a TIE
                self.gameOver(true);
                sim.addCompletedGameToHistory();
                self.ShowGameAlert('Final Score: ' + self.homeTeamInfo().teamName() + ' ' + self.homeTeamScore() +
                    ' - ' + self.awayTeamInfo().teamName() + ' ' + self.awayTeamScore() + ' (TIE)', {
                    title: 'Game Over - Overtime Tie',
                    tone: 'final'
                });
            }
            else {
                // Scores differ - game is over (but this shouldn't happen in sim as one team should have scored)
                self.gameOver(true);
                sim.addCompletedGameToHistory();
                self.ShowGameAlert('Final Score: ' + self.homeTeamInfo().teamName() + ' ' + self.homeTeamScore() +
                    ' - ' + self.awayTeamInfo().teamName() + ' ' + self.awayTeamScore(), {
                    title: 'Game Over',
                    tone: 'final'
                });
            }
        }
        else {
            // Playoff OT: 15-minute periods until winner, 3 TOs every 2 periods
            if (self.homeTeamScore() === self.awayTeamScore()) {
                // Still tied in playoff OT, start another period and increment period pair count
                self.otPlayoffPeriodPairCount(self.otPlayoffPeriodPairCount() + 1);
                
                // Reset timeouts every 2 periods
                if (self.otPlayoffPeriodPairCount() % 2 === 1) {
                    self.homeTeamTimeOuts(MODULES.Constants.PLAYOFF_OT_TIMEOUTS_PER_PERIOD_PAIR);
                    self.awayTeamTimeOuts(MODULES.Constants.PLAYOFF_OT_TIMEOUTS_PER_PERIOD_PAIR);
                }
                
                self.PrepareNextOTPeriod();
            }
            else {
                // Someone won in playoff OT
                self.gameOver(true);
                sim.addCompletedGameToHistory();
                self.ShowGameAlert('Final Score: ' + self.homeTeamInfo().teamName() + ' ' + self.homeTeamScore() +
                    ' - ' + self.awayTeamInfo().teamName() + ' ' + self.awayTeamScore(), {
                    title: 'Game Over',
                    tone: 'final'
                });
            }
        }
    };

    self.PrepareNextOTPeriod = function () {
        //Determine who receives next OT period kickoff (alternating from previous)
        let nextReceiver = self.periodKickoffReceivingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        
        //Reset first kickoff flag for next period to properly track new possession
        self.otFirstKickoffInProgress(true);
        
        //Do NOT reset possession counts - they persist across OT periods
        //The EP/2pt rule is based on opponent's lifetime OT possession count, not per-period
        
        self.PreparePeriodKickoff(nextReceiver);
        
        // Calculate OT period number for display (1 OT, 2 OT, etc.)
        let otPeriodNumber = self.currentQuarter() - 4;
        
        self.ShowGameAlert('End of ' + otPeriodNumber + ' OT - ' + (nextReceiver === self.homeTeamID() ? self.homeTeamInfo().teamCityAndName() : self.awayTeamInfo().teamCityAndName()) +
            ' will receive the next kickoff.', {
            title: 'End of Overtime Period',
            tone: 'quarter'
        });
    };

})(jQuery);

