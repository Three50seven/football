(function ($) {
    var self = this;

    //Timer Source: https://stackoverflow.com/questions/20467548/knockout-js-how-to-implement-countdown-timer
    //GAME TIMER VARIABLES
    self.currentQuarter = ko.observable(1);
    self.timeOfPossession = ko.observable(0);
    self.isBeginningOfHalf = true; //flag to indicate when the beginning of a half occurs
    self.timerId = 0;
    self.elapsedTime = ko.observable(0);
    self.elapsedTimeAtLastPlay = 0; //elapsedTime snapshot taken after the previous play, so each play only counts the ticks that happen during it
    self.initialTime = ko.observable(MODULES.Constants.MAX_TIME_OF_QUARTER);
    self.isRunning = ko.observable(false);
    self.gameOver = ko.observable(false);
    self.lastTimeoutTeam = ko.observable(0); //tracks the team that most recently called a timeout, prevents back-to-back timeouts by the same team
    self.playClockTimerId = 0;
    self.playClockRemaining = ko.observable(MODULES.Constants.PLAY_CLOCK_NORMAL);
    self.quarterEndPendingAfterTry = false;
    self.twoMinuteWarningPending = false; //set when the clock crosses 2:00 during a play, announced after the play finishes
    self.twoMinuteWarningDoneForHalf = false; //one warning per half (2nd and 4th quarters)
    self.quarterEndPendingAfterPlay = false; //set when time expires during a play, announced after the play finishes
    self.deferPeriodAlerts = false; //true only while a play/kick is being recorded, removed right after its time hits the clock
    self.isGamePaused = ko.observable(false);
    self.wasGameClockRunningBeforePause = false;
    self.wasPlayClockRunningBeforePause = false;
    //bumped by every clock start/stop. The alert dialog reads it before and after it is on
    //screen so it can tell whether the game touched a clock while the dialog was up - see
    //ui/alert.model.js.
    self.clockEpoch = 0;
    self.consecutiveDelayOfGamePenalties = ko.observable(0); //tracks repeated delay of game violations by the team currently snapping the ball

    //FUNCTIONS
    self.currentQuarterDisplay = ko.computed(function () {
        if (self.gameOver())
            return 'Final';

        if (self.currentQuarter() >= 5) {
            // Calculate which OT period (1 OT, 2 OT, 3 OT, etc.)
            let otPeriodNumber = self.currentQuarter() - 4;
            return otPeriodNumber + ' OT';
        }
        
        return UTILITIES.getNumberWithEnding(self.currentQuarter());
    });
    self.remainingTime = ko.computed(function () {
        return self.initialTime() - self.elapsedTime();
    });
    //display time source: https://stackoverflow.com/questions/3733227/javascript-seconds-to-minutes-and-seconds
    self.remainingTimeDisplay = ko.computed(function () {
        return UTILITIES.getTimeDisplay(self.remainingTime());
    });
    self.playClockDisplay = ko.computed(function () {
        return Math.max(self.playClockRemaining(), 0);
    });
    self.StartCounter = function () {
        //self.elapsedTime(0); //do not reset the counter each time counter is started
        if (self.gameOver())
            return;

        clearInterval(self.timerId);
        self.clockEpoch++;
        self.isRunning(true);
        self.timerId = window.setInterval(function () {
            //An alert dialog is not modal, so the tick itself has to be held while one is up. The
            //native alert() this replaced froze the whole event loop and got this for free.
            //Note this guards the interval only, never AdvanceTime itself - recordTimeOfPossession
            //calls AdvanceTime directly to fast-forward the simulated time of a play, and that
            //accounting must still run even if it happens to record a play while an alert is showing.
            if (typeof self.gameAlertIsOpen === 'function' && self.gameAlertIsOpen())
                return;

            // Pause clock during overtime setup (before "Start Overtime" is clicked)
            if (typeof self.isOvertimeGame === 'function' && self.isOvertimeGame() && 
                typeof self.otCoinTossSelected === 'function' && 
                !self.otCoinTossSelected())
                return;

            self.AdvanceTime(1);
        }, MODULES.GameVariables.TimeIntervalCountDown);
    };
    self.StopCounter = function () {
        clearInterval(self.timerId);
        self.clockEpoch++;
        self.isRunning(false);
    };
    //starts (or restarts) the play clock the offense has to snap the ball; 40s after a normal play, 25s after an administrative stoppage
    self.StartPlayClock = function (seconds) {
        clearInterval(self.playClockTimerId);
        self.clockEpoch++;
        self.playClockRemaining(seconds);

        self.playClockTimerId = window.setInterval(function () {
            //pause the play clock while special teams/point-after formations are being set up,
            //and while an alert is on screen - including when the play that raised the alert then
            //restarts the play clock behind the player's back
            if (self.gameOver() || self.showKickoffControls() || self.pointAttemptAfterTouchDown() ||
                (typeof self.gameAlertIsOpen === 'function' && self.gameAlertIsOpen()))
                return;

            // Pause play clock during overtime setup (before "Start Overtime" is clicked)
            if (typeof self.isOvertimeGame === 'function' && self.isOvertimeGame() && 
                typeof self.otCoinTossSelected === 'function' && 
                !self.otCoinTossSelected())
                return;

            self.playClockRemaining(self.playClockRemaining() - 1);

            if (self.playClockRemaining() <= 0) {
                clearInterval(self.playClockTimerId);
                playMaker.delayOfGamePenalty();
            }
        }, MODULES.GameVariables.TimeIntervalCountDown);
    };
    self.StopPlayClock = function () {
        clearInterval(self.playClockTimerId);
        self.clockEpoch++;
        self.playClockTimerId = 0;
    };
    self.PauseGame = function () {
        if (!self.gameStarted() || self.gameOver() || self.isGamePaused())
            return;

        self.wasGameClockRunningBeforePause = self.isRunning();
        self.wasPlayClockRunningBeforePause = self.playClockTimerId !== 0;
        self.StopCounter();
        self.StopPlayClock();
        self.isGamePaused(true);
    };
    self.ResumeGame = function () {
        if (!self.isGamePaused())
            return;

        self.isGamePaused(false);
        if (self.wasGameClockRunningBeforePause)
            self.StartCounter();
        if (self.wasPlayClockRunningBeforePause)
            self.StartPlayClock(self.playClockRemaining());
    };
    //moves the game clock forward by the given number of seconds and handles the end of a quarter/game when time expires
    self.AdvanceTime = function (seconds) {
        if (self.gameOver() || !seconds || seconds <= 0)
            return;

        self.elapsedTime(Math.min(self.elapsedTime() + seconds, self.initialTime()));

        //let the current play finish before announcing the two-minute warning or ending the quarter
        if (self.deferPeriodAlerts) {
            self.CheckTwoMinuteWarning();
            if (self.remainingTime() <= 0)
                self.quarterEndPendingAfterPlay = true;
            return;
        }

        self.CheckTwoMinuteWarning();
        self.CompletePendingPeriodAlerts();
        if (self.gameOver() || self.quarterEndPendingAfterTry)
            return;

        if (self.remainingTime() <= 0) {
            if (self.pointAttemptAfterTouchDown()) {
                self.quarterEndPendingAfterTry = true;
                self.StopCounter();
                self.StopPlayClock();
            }
            else {
                self.EndQuarter();
            }
        }
    };
    //announces any period stoppage crossed while a play was being resolved - the two-minute warning
    //first, then the quarter/game end. returns true when a stoppage was announced.
    self.CompletePendingPeriodAlerts = function () {
        let announcedStoppage = false;

        if (self.twoMinuteWarningPending && !self.gameOver()) {
            self.twoMinuteWarningPending = false;
            self.AnnounceTwoMinuteWarning();
            announcedStoppage = true;
        }

        if (self.quarterEndPendingAfterPlay && !self.gameOver() && !self.quarterEndPendingAfterTry) {
            self.quarterEndPendingAfterPlay = false;
            if (self.remainingTime() <= 0) {
                if (self.pointAttemptAfterTouchDown()) {
                    self.quarterEndPendingAfterTry = true;
                    self.StopCounter();
                    self.StopPlayClock();
                }
                else {
                    self.EndQuarter();
                }
                announcedStoppage = true;
            }
        }

        return announcedStoppage;
    };
    //flags the two-minute warning once the clock reaches 2:00 in the 2nd or 4th quarter
    self.CheckTwoMinuteWarning = function () {
        if (self.gameOver() || self.twoMinuteWarningPending || self.twoMinuteWarningDoneForHalf)
            return false;

        if (self.currentQuarter() !== 2 && self.currentQuarter() !== 4)
            return false;

        if (self.remainingTime() > MODULES.Constants.TWO_MINUTE_WARNING_SECONDS)
            return false;

        if (self.remainingTime() <= 0)
            return false;

        self.twoMinuteWarningPending = true;
        self.twoMinuteWarningDoneForHalf = true;
        return true;
    };
    //announces the two-minute warning immediately - the play that crossed 2:00 is already finished
    self.AnnounceTwoMinuteWarning = function () {
        if (self.gameOver() || self.remainingTime() <= 0)
            return;

        self.StopCounter(); //the warning is an administrative stoppage, just like a quarter ending
        self.StopPlayClock();
        //the play clock is restarted from onDismiss so the offense gets its full 25 seconds to
        //read the warning, exactly as it did while the native alert() blocked the page
        self.ShowGameAlert('Two minute warning - ' + self.remainingTimeDisplay() + ' remaining in the ' + UTILITIES.getNumberWithEnding(self.currentQuarter()) + ' quarter', {
            title: 'Two Minute Warning',
            tone: 'quarter',
            onDismiss: function () {
                self.StartPlayClock(MODULES.Constants.PLAY_CLOCK_SHORT);
            }
        });
    };
    self.CompleteQuarterAfterTry = function () {
        if (!self.quarterEndPendingAfterTry)
            return;

        self.quarterEndPendingAfterTry = false;
        self.EndQuarter();
    };
    self.EndQuarter = function () {
        self.StopCounter();
        self.elapsedTime(0);
        self.elapsedTimeAtLastPlay = 0; //a new quarter starts the game clock over
        self.twoMinuteWarningPending = false;
        self.quarterEndPendingAfterPlay = false;
        
        // Reset throwaways for the new quarter
        if (self.homeTeamThrowaways) self.homeTeamThrowaways(0);
        if (self.awayTeamThrowaways) self.awayTeamThrowaways(0);
        let endingQuarter = self.currentQuarter();

        if (endingQuarter === 2) { //end of the first half - timeouts reset for the second half
            self.twoMinuteWarningDoneForHalf = false; //each half gets its own warning
            self.homeTeamTimeOuts(3);
            self.awayTeamTimeOuts(3);
        }

        self.currentQuarter(endingQuarter + 1);

        if (endingQuarter === 2) {
            let secondHalfReceiver = self.teamReceivingInitialKickoff() === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
            self.PreparePeriodKickoff(secondHalfReceiver);
            self.ShowGameAlert('Halftime - ' + (secondHalfReceiver === self.homeTeamID() ? self.homeTeamInfo().teamCityAndName() : self.awayTeamInfo().teamCityAndName()) +
                ' will receive the second-half kickoff.', {
                title: 'Halftime',
                tone: 'quarter'
            });
        }
        else if (endingQuarter === 4) {
            if (self.homeTeamScore() === self.awayTeamScore()) {
                // Reset coin toss for overtime
                self.coinTossValue(0);
                
                // Randomly determine coin toss winner
                let coinFlip = UTILITIES.getRandomInt(1, 2); // 1 = home, 2 = away
                let overtimeReceiver = coinFlip === 1 ? self.homeTeamID() : self.awayTeamID();
                
                // Set coin toss state for UI
                self.coinTossWinner(overtimeReceiver);
                self.coinTossLoser(overtimeReceiver === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID());
                self.coinTossWinningOption('receive'); // Default to receive
                self.teamReceivingInitialKickoff(overtimeReceiver);
                
                if (self.InitializeOvertime && typeof self.InitializeOvertime === 'function') {
                    self.InitializeOvertime(!!(self.isPlayoffGame && self.isPlayoffGame()));
                }
                
                self.ShowGameAlert('End of regulation - the score is tied, heading to overtime!\n\nUse the coin toss controls below to decide who receives the kickoff.', {
                    title: 'Overtime - Coin Toss',
                    tone: 'quarter'
                });
            }
            else {
                self.gameOver(true);
                sim.addCompletedGameToHistory();
                self.ShowGameAlert('Final Score: ' + self.homeTeamInfo().teamName() + ' ' + self.homeTeamScore() +
                    ' - ' + self.awayTeamInfo().teamName() + ' ' + self.awayTeamScore(), {
                    title: 'Game Over',
                    tone: 'final'
                });
            }
        }
        else if (endingQuarter >= 5) {
            //OVERTIME QUARTER END HANDLING
            if (self.HandleOTQuarterEnd && typeof self.HandleOTQuarterEnd === 'function') {
                self.HandleOTQuarterEnd();
            }
        }
        else {
            //the quarter break is an administrative stoppage - the clock stays stopped until the next snap, and
            //the play clock only restarts once the dialog is dismissed so the next snap still gets its full 25 seconds
            self.ShowGameAlert('End of the ' + UTILITIES.getNumberWithEnding(endingQuarter) + ' quarter', {
                title: 'End of the ' + UTILITIES.getNumberWithEnding(endingQuarter) + ' Quarter',
                tone: 'quarter',
                onDismiss: function () {
                    self.StartPlayClock(MODULES.Constants.PLAY_CLOCK_SHORT);
                }
            });
        }
    };
    self.PreparePeriodKickoff = function (receivingTeam) {
        self.periodKickoffReceivingTeam = receivingTeam;
        self.currentTeamWithBall(receivingTeam);
        self.isBeginningOfHalf = true;
        self.isKickoff(true);
        self.SetupKickoff();
    };
    //shared timeout logic used by both teams; disallows the same team from calling consecutive timeouts
    self.CallTeamTimeout = function (teamId) {
        if (self.gameOver())
            return;

        if (self.lastTimeoutTeam() === teamId) {
            self.ShowGameAlert('The same team cannot call back-to-back timeouts.', {
                title: 'Timeout Not Allowed',
                tone: 'warning'
            });
            return;
        }

        let timeoutsRemaining = teamId === self.homeTeamID() ? self.homeTeamTimeOuts() : self.awayTeamTimeOuts();

        if (timeoutsRemaining <= 0) {
            self.ShowGameAlert('No Timeouts Remaining', {
                title: 'No Timeouts Remaining',
                tone: 'warning'
            });
            return;
        }

        if (teamId === self.homeTeamID())
            self.homeTeamTimeOuts(self.homeTeamTimeOuts() - 1);
        else
            self.awayTeamTimeOuts(self.awayTeamTimeOuts() - 1);

        self.lastTimeoutTeam(teamId);
        self.StopCounter(); //timeout stops the clock until the next snap
        self.StartPlayClock(MODULES.Constants.PLAY_CLOCK_SHORT); //administrative stoppage - next snap only gets 25 seconds
        self.ShowGameAlert('Timeout Called', {
            title: HELPERS.getTeamInfo(teamId).teamName() + ' called a Timeout, they have ' + (timeoutsRemaining - 1) + ' remaining.',
            tone: 'info'
        });
    };
    self.CallHomeTimeout = function () {
        self.CallTeamTimeout(self.homeTeamID());
    };
    self.CallAwayTimeout = function () {
        self.CallTeamTimeout(self.awayTeamID());
    };
})(jQuery);