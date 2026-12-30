var playMaker = {
    init: function (playSelected) {
        playMaker.play(playSelected);
    },

    initPlayAfterTouchdown: function () {
        playMaker.playAfterTouchdown();
    },

    display: function (playText, team) {
        if (team) {
            $("#lastPlayTeamIcon").attr("src", team.teamImage()).show();
            $("#lastPlayTeamName").text(team.teamCityAndName());
            $("#lastPlaySeparator").show();
        }
        else {
            $("#lastPlayTeamIcon").attr("src", "").hide();
            $("#lastPlayTeamName").text("");
            $("#lastPlaySeparator").hide();
        }

        $("#playResult").text(playText);

        let lastPlay = $(".last-play-container");
        lastPlay.removeClass("last-play-update");
        if (lastPlay.length)
            void lastPlay[0].offsetWidth;
        lastPlay.addClass("last-play-update");
        playMaker.displayPlayToast(null, null, playText, team);
    },

    displayPlayToast: function (score, type, playText, team) {
        let labels = {};
        labels[SCORE_TYPES.TOUCHDOWN] = 'TOUCHDOWN';
        labels[SCORE_TYPES.FIELDGOAL] = 'FIELD GOAL IS GOOD';
        labels[SCORE_TYPES.EXTRAPOINT] = 'THE EXTRA POINT IS GOOD';
        labels[SCORE_TYPES.TWOPOINTCONVERSION] = 'THE POINT CONVERSION IS GOOD';
        labels[SCORE_TYPES.SAFETY] = 'SAFETY';

        let feedback = $("#field-score-feedback");
        let field = $("#field-img");
        let ball = $("#ball-position-img");
        if (!feedback.length || !field.length || !ball.length)
            return;

        if (score !== null && type !== null && team) {
            feedback.text(team.teamCityAndName() + ' -  + ' + score + ' ' + labels[type]);
        }
        else {
            feedback.text((team ? team.teamCityAndName() : '') + ' - ' + playText + ' - ' + HELPERS.getDownText(self.currentDown(), self.yardsToFirst()) + ', ball on the ' + HELPERS.getYardText());
        }

        //the toast only ever wears a tone class; main.css maps .field-score-feedback-tone-* onto
        //--toast-accent (mirroring the alert dialog's --alert-accent split), so every color lives
        //in CSS. Strip all tones on the reset line so one play's accent cannot leak into the next.
        let toneClass = 'field-score-feedback-tone-' + HELPERS.getPlayToastTone(type, playText);
        feedback.removeClass("field-score-feedback-active " + HELPERS.fieldScoreFeedbackToneClasses)
            .css('left', '0px');

        let ballLeft = parseFloat(ball.css('margin-left')) || 0;
        let fieldWidth = field.width();
        feedback.css('max-width', Math.max(fieldWidth * 0.72, 120) + 'px');
        feedback.addClass("field-score-feedback-active").addClass(toneClass);

        let feedbackWidth = feedback.outerWidth();
        let feedbackLeft = ballLeft + 10;
        if (feedbackLeft + feedbackWidth > fieldWidth - 4)
            feedbackLeft = Math.max(4, ballLeft - feedbackWidth - 10);
        feedback.css('left', feedbackLeft + 'px');

    },

    //the 2nd and 4th quarters are the ends of each half and overtime are when an offense is most likely to try to stop the clock
    isHigherChanceOffenseStopsClock: function () {
        return self.currentQuarter() === 2 || self.currentQuarter() >= 4;
    },

    //a run can carry out of bounds (stopping the clock) on any short gain - negative, zero, or under the first-down
    //marker - much more likely at the end of a half (2nd/4th quarter and overtime) when the offense is trying to
    //stop the clock. a leading offense does the opposite and stays in bounds to run out the clock.
    //never on a touchdown (the score stops the clock on its own) or a live-ball turnover (the defense has the ball)
    rollOutOfBounds: function (playSelected, yardsGained, yardsNeededForFirst, isTouchdown, isLiveBallTurnover) {
        if (playSelected !== GAME_PLAY_TYPES.RUN || isTouchdown || isLiveBallTurnover)
            return false;

        let isShortGain = yardsGained < Math.max(yardsNeededForFirst, MODULES.Constants.RUN_OUT_OF_BOUNDS_MAX_YARDS);
        if (!isShortGain)
            return false;

        let outOfBoundsChance = MODULES.Constants.RUN_OUT_OF_BOUNDS_CHANCE_PERCENT;
        if (playMaker.isHigherChanceOffenseStopsClock()) {
            outOfBoundsChance = playMaker.isOffenseLeading()
                ? MODULES.Constants.RUN_OUT_OF_BOUNDS_LEADING_END_OF_HALF_CHANCE_PERCENT
                : MODULES.Constants.RUN_OUT_OF_BOUNDS_END_OF_HALF_CHANCE_PERCENT;
        }

        return UTILITIES.getRandomInt(1, 100) <= outOfBoundsChance;
    },

    //the offense is leading when its score is ahead - a leading ball carrier stays in bounds late to run out the clock
    isOffenseLeading: function () {
        if (self.currentTeamWithBall() === self.homeTeamID())
            return self.homeTeamScore() > self.awayTeamScore();
        if (self.currentTeamWithBall() === self.awayTeamID())
            return self.awayTeamScore() > self.homeTeamScore();
        return false;
    },

    getPlayResult: function (playSelected, pointAttemptPlayType) {
        let downAtSnap = self.currentDown();
        let _yards = 0;
        let _playResultText = UTILITIES.splitAndTitleCase(playSelected);
        let _penaltyText = '';
        let _positiveYards = false;
        let _negativeYards = false;
        let bigYardPlay = UTILITIES.getRandomInt(1, 100) >= 85;
        let yardageMax = 15;
        let turnover = false;
        let isLiveBallTurnover = false;
        let isKickoffAlreadySetup = false; //true once a safety/2pt conversion has already placed the ball for the next kickoff
        let distanceToGoalLine = self.yardsToTouchdown(); //distance needed for a touchdown before this play's yardage is applied
        let isOverthrownIncomplete = false; //a pass thrown beyond the back of the end zone is incomplete, not a touchdown
        let isIncompletePass = false; //true when this pass fell incomplete - kept separate from a completion that gained zero yards
        let isOutOfBounds = false; //true when the ball carrier was forced out of bounds - also a clock-stopping play
        let isPenalty = false; //true when a penalty has occurred on this play
        let chosenPenalty = null; //the drawn Penalties-table entry, with enforced yards and resolved committing side
        let penaltyCommittedBy = null; //OFFENSE or DEFENSE - the unit flagged for the foul
        let isLossOfDown = false; //true when the foul costs the offense a down (e.g. intentional grounding) - scoped per play so it never leaks into the next snap
        let liveBallTurnoverType = ''; //INTERCEPTION or FUMBLE - which ball the defense just recovered
        let isTurnoverNegatedByPenalty = false; //true when a defensive flag handed the recovered ball back to the offense

        self.playCountForPossession(self.playCountForPossession() + 1);
        self.consecutiveDelayOfGamePenalties(0); //the ball was snapped, so the delay of game streak is broken

        //Chance of a big yard play is increased
        if (bigYardPlay)
            yardageMax = distanceToGoalLine;

        if (MODULES.GameVariables.DiceSumTotal >= 7)
            _positiveYards = true;

        if (MODULES.GameVariables.DiceSumTotal <= 3)
            _negativeYards = true;

        //HANDLE TWO POINT CONVERSION (after touchdown) PLAYS:
        if (playSelected === GAME_PLAY_TYPES.TWOPOINTCONVERSION) {
            let attemptingTeam = self.pointAttemptTeamId || self.currentTeamWithBall();
            let defensiveTeam = attemptingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
            let defensiveReturn = UTILITIES.getRandomInt(1, 100) <= 2;
            let conversionSucceeded = pointAttemptPlayType === GAME_PLAY_TYPES.PASS
                ? MODULES.GameVariables.DiceSumTotal >= 7
                : MODULES.GameVariables.DiceSumTotal >= 6;

            self.currentTeamWithBall(attemptingTeam);

            if (defensiveReturn) {
                self.currentTeamWithBall(defensiveTeam);
                _playResultText = UTILITIES.getRandomInt(1, 2) === 1
                    ? 'FUMBLE RECOVERED AND RETURNED FOR 2 POINTS'
                    : 'INTERCEPTED AND RETURNED FOR 2 POINTS';
                playMaker.addScore(SCORE_TYPES.TWOPOINTCONVERSION);
            }
            else if (conversionSucceeded) {
                _yards = MODULES.Constants.TWO_POINT_CONVERSION_SPOT;
                _playResultText = 'TWO POINT CONVERSION GOOD';
                playMaker.addScore(SCORE_TYPES.TWOPOINTCONVERSION);
            }
            else {
                _playResultText = pointAttemptPlayType === GAME_PLAY_TYPES.PASS
                    ? 'TWO POINT CONVERSION FAILED - PASS INCOMPLETE'
                    : 'TWO POINT CONVERSION FAILED - RUN STOPPED';
            }

            let conversionResult = new MODULES.Constructors.PlayResult(_yards, _playResultText, defensiveReturn, playSelected);
            playMaker.recordPlay(conversionResult);
            conversionResult.wasRecorded = true;

            self.isTwoPointConversion(false);
            self.currentTeamWithBall(defensiveTeam);
            self.yardsTraveled(0);
            self.yardsToFirst(10);
            self.currentDown(1);
            self.isKickoff(true);
            self.SetupKickoff();
            self.ShowHideSpecialTeamsMenu();
            self.CompleteQuarterAfterTry();

            return conversionResult;
        }

        // THROWAWAY PLAY - Let Quarterback throw the ball away to avoid a sack or potential interception on a bad roll (simulates reading the defense)
        if (playSelected === GAME_PLAY_TYPES.THROWAWAY) {
            _yards = 0;
            _playResultText = 'THROWAWAY - NO YARDAGE';
            isIncompletePass = true;
            isLossOfDown = false; // flag to indicate if the play results in a loss of down

            let intentionalGroundingChance = MODULES.Constants.INTENTIONAL_GROUNDING_CHANCE_PERCENT;
            let currentTeamId = self.currentTeamWithBall();
            let throwawaysUsed = currentTeamId === self.homeTeamID() ? self.homeTeamThrowaways() : self.awayTeamThrowaways();
            let maxThrowaways = MODULES.Constants.THROWAWAY_PER_QUARTER;

            if (throwawaysUsed > maxThrowaways) {
                // Increase the chance for each throwaway over the limit.
                intentionalGroundingChance += (throwawaysUsed - maxThrowaways) * 15;
            }

            // add a chance of an intential grounding penalty
            if (UTILITIES.getRandomInt(1, 100) <= intentionalGroundingChance) {
                let chanceOfSpotFoul = UTILITIES.getRandomInt(1, 100);
                if (chanceOfSpotFoul <= 10) {
                    _yards -= UTILITIES.getRandomInt(1, 10); // apply a loss of more yards that are deducted from the total yard loss of 10 (like a sack behind the line of scrimmage)
                }

                //spot foul off the Penalties table - the constant only backstops a missing entry
                let intentionalGroundingPenalty = playMaker.getPenaltyByName('Intentional Grounding');
                let groundingYards = intentionalGroundingPenalty ? intentionalGroundingPenalty.yards : 10;
                _yards -= Math.max(groundingYards + _yards, 0); // enforce the full loss from the post-sack spot
                _playResultText = 'THROWAWAY - INTENTIONAL GROUNDING PENALTY - ' + groundingYards + ' YARD PENALTY - Loss of Down';

                //add a flag to show a penalty alert - the foul is committed by the offense
                isPenalty = true;
                isLossOfDown = true; // intentional grounding results in a loss of down
                chosenPenalty = intentionalGroundingPenalty
                    ? { name: intentionalGroundingPenalty.name, yards: groundingYards, penaltySideOfBall: intentionalGroundingPenalty.penaltySideOfBall, automaticFirstDown: intentionalGroundingPenalty.automaticFirstDown }
                    : { name: 'Intentional Grounding', yards: groundingYards, penaltySideOfBall: MODULES.PENALTY_SIDE_OF_BALL_TYPES.OFFENSE, automaticFirstDown: false };
                penaltyCommittedBy = chosenPenalty.penaltySideOfBall;
            }
        }

        //POSITIVE YARDAGE PLAYS
        if (_positiveYards && playSelected === GAME_PLAY_TYPES.PASS) {
            _yards = UTILITIES.getRandomInt(1, yardageMax);

            //a pass thrown past the goal line plus the depth of the end zone sails out the back - ruled incomplete
            if (distanceToGoalLine > 0 && _yards >= distanceToGoalLine + MODULES.Constants.END_ZONE_YARDS) {
                _yards = 0;
                isOverthrownIncomplete = true;
                isIncompletePass = true;
                _playResultText = _playResultText + ' Incomplete - Overthrown';
            }
            else {
                _playResultText = _playResultText + ' Complete';
            }
        }
        if (_positiveYards && playSelected === GAME_PLAY_TYPES.RUN) {
            _yards = UTILITIES.getRandomInt(1, yardageMax);
            _yards = HELPERS.capRunYardsAtGoalLine(_yards, distanceToGoalLine);            

            _playResultText = _playResultText + ' Successful';
        }
        //NEGATIVE YARDAGE PLAYS
        if (_negativeYards && playSelected === GAME_PLAY_TYPES.PASS) {
            _yards = UTILITIES.getRandomInt(1, 15) * -1;
            _playResultText = 'Sacked for a loss';
        }
        if (_negativeYards && playSelected === GAME_PLAY_TYPES.RUN) {
            _yards = UTILITIES.getRandomInt(1, 15) * -1;
            _playResultText = _playResultText + ' - tackled for a loss';
        }
        //NO GAIN PLAYS
        if (!_positiveYards && !_negativeYards && !isOverthrownIncomplete && playSelected === GAME_PLAY_TYPES.PASS) {
            //a no-gain pass is usually incomplete, but the quarterback can also connect on a quick throw for no gain
            if (UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.NO_GAIN_PASS_COMPLETION_CHANCE_PERCENT) {
                _playResultText = _playResultText + ' Complete - No Gain';
            }
            else {
                isIncompletePass = true;
                _playResultText = _playResultText + ' Incomplete';
            }
        }
        if (!_positiveYards && !_negativeYards && playSelected === GAME_PLAY_TYPES.RUN) {
            _playResultText = _playResultText + ' for no gain';
        }

        //TURNOVER CHECKS - run before the flag is drawn so the penalty decision below already
        //knows whether the defense is about to recover this ball (an interception or a fumble)
        if (playSelected === GAME_PLAY_TYPES.PASS && UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.INTERCEPTION_CHANCE_PERCENT) {
            turnover = true;
            isLiveBallTurnover = true;
            liveBallTurnoverType = 'INTERCEPTION';
            _playResultText = 'Pass INTERCEPTED';
        }
        else {
            let canFumble = playSelected === GAME_PLAY_TYPES.RUN ||
                (playSelected === GAME_PLAY_TYPES.PASS && (_positiveYards || _negativeYards) && !isOverthrownIncomplete);

            if (canFumble && UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.FUMBLE_CHANCE_PERCENT) {
                turnover = true;
                isLiveBallTurnover = true;
                liveBallTurnoverType = 'FUMBLE';
                _playResultText += ' - FUMBLE RECOVERED BY DEFENSE';
            }
        }

        // Check for random penalties on normal plays
        if (!isPenalty && (playSelected === GAME_PLAY_TYPES.PASS || playSelected === GAME_PLAY_TYPES.RUN)) {
            if (UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.MAIN_PENALTY_PERCENT) {
                //work on a copy so the shared Penalties table is never mutated by the filters below
                let eligible = (MODULES.GameVariables.Penalties || []).slice();
                //narrow to flags that can occur on this play call - PASS-type flags only on
                //passes, GENERAL-type flags on either; PRESNAP flags never fire here
                if (playSelected === GAME_PLAY_TYPES.PASS) {
                    eligible = eligible.filter(p => p.penaltyType === MODULES.PENALTY_TYPES.PASS || p.penaltyType === MODULES.PENALTY_TYPES.GENERAL);
                }
                else {
                    eligible = eligible.filter(p => p.penaltyType === MODULES.PENALTY_TYPES.GENERAL);
                }
                //roll once for which unit commits the foul, then keep only flags that unit can commit;
                //an ANY-sided flag is committable by either unit, a fixed-side flag only by its own unit
                penaltyCommittedBy = UTILITIES.getRandomInt(0, 1) === 0 ? MODULES.PENALTY_SIDE_OF_BALL_TYPES.OFFENSE : MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE;
                eligible = eligible.filter(p => p.penaltySideOfBall === MODULES.PENALTY_SIDE_OF_BALL_TYPES.ANY || p.penaltySideOfBall === penaltyCommittedBy);
                //each surviving flag keeps its own chance of actually being thrown
                eligible = eligible.filter(p => UTILITIES.getRandomInt(1, 100) <= p.chance);
                //choose a random penalty from the remaining eligible penalties
                if (eligible.length > 0) {
                    let drawn = eligible[UTILITIES.getRandomInt(0, eligible.length - 1)];
                    //an ANY-sided flag is committed by whichever unit the roll above picked
                    penaltyCommittedBy = drawn.penaltySideOfBall === MODULES.PENALTY_SIDE_OF_BALL_TYPES.ANY ? penaltyCommittedBy : drawn.penaltySideOfBall;
                    isPenalty = true;

                    //a foul by the offense moves the ball backwards (half-the-distance near
                    //its own goal, via the shared cap); a foul by the defense moves it forwards
                    //first - determine benefits and whether the offended team would choose to decline the penalty
                    //an offended team may decline any penalty unless a specific rule expressly states otherwise 
                    //(such as certain personal foul or disqualification rules that still result in an ejection or 
                    //fine regardless of whether the yardage/down penalty is accepted or declined).
                    let enforcedYards = drawn.yards;
                    //the flag is judged on the play's outcome BEFORE enforcement touches _yards -
                    //on yardage alone the offended team always gains by accepting (_yards -
                    //enforcedYards only ever helps the defense, _yards + enforcedYards only ever
                    //helps the offense), so only the down or the score can justify declining.
                    //a play that just turned the ball over never scored, whatever its yardage says
                    let playOutcomeYards = _yards;
                    let playAlreadyScored = !turnover && playOutcomeYards >= distanceToGoalLine;
                    let penaltyDeclined = false;
                    if (penaltyCommittedBy === MODULES.PENALTY_SIDE_OF_BALL_TYPES.OFFENSE) {
                        enforcedYards = playMaker.getCappedOffensivePenaltyYards(drawn.yards);

                        //the defense decides: accepting can only push the offense further back, so
                        //the only outcome worth keeping is the down the play just won - a failed
                        //3rd/4th-down snap. Accepting replays that down (see DETERMINE DOWN below)
                        //and hands it back, so declining preserves the 4th down or the turnover on
                        //downs the defense just forced. A flag also never rescues a score -
                        //enforcement can pull a touchdown back off the board
                        let failedToConvert = playOutcomeYards < self.yardsToFirst();
                        let offenseJustLostTheDown = downAtSnap >= 3;
                        penaltyDeclined = !playAlreadyScored && offenseJustLostTheDown && failedToConvert;

                        if (!penaltyDeclined) {
                            //an accepted offensive foul replays the down from behind the line of
                            //scrimmage: the play's own gain (or loss) is wiped and the flag is
                            //walked off from the snap - 1st & 10 plus a 10 yard flag is 1st & 20,
                            //matching how applyOffensivePenaltyYards walks a dead-ball flag off
                            //the sticks (subtracting from the gain instead would let a 10 yard
                            //completion cancel a 10 yard flag and leave the sticks untouched)
                            _yards = -enforcedYards;
                        }
                    }
                    else {
                        //a penalty cannot score - cap a defensive enforcement at the goal line
                        enforcedYards = Math.min(enforcedYards, Math.max(distanceToGoalLine - 1, 0));

                        if (turnover) {
                            //the defense just recovered this ball (an interception or a fumble),
                            //so a foul by the defense sends the possession back to the offense:
                            //the offense accepts the flag and wipes the turnover it just conceded
                            //- on any down, even a 4th-down attempt, where the enforced flag hands
                            //the offense its down (or its try at it) back
                            //
                            //the recovery is wiped, and with it the play's own yardage -
                            //only the flag is enforced, walked off from the line of scrimmage
                            //(the cap above keeps it short of the goal line, so an accepted
                            //flag can never put the ball across it)
                            _yards = enforcedYards;
                            turnover = false;
                            isLiveBallTurnover = false;
                            isTurnoverNegatedByPenalty = true;
                        }
                        else {
                            //the offense decides: accepting can only push the offense forward, and an
                            //automatic first down is always worth taking, so the only outcome worth
                            //keeping is one no flag can beat - a touchdown already on the board.
                            //Enforcing would book the score as the flag instead of the play itself
                            penaltyDeclined = playAlreadyScored;

                            if (!penaltyDeclined) {
                                //apply the play gain first; enforcement cannot carry the ball into the end zone
                                enforcedYards = Math.min(drawn.yards, Math.max(distanceToGoalLine - playOutcomeYards - 1, 0));
                                _yards += enforcedYards;
                            }
                        }
                    }                   

                    //apply the penalty if it was not declined
                    if (penaltyDeclined) {
                        isPenalty = false;
                    }
                    else {
                        //attach the enforced (post-cap) entry so recordGameStats attributes it as-is
                        chosenPenalty = { name: drawn.name, yards: enforcedYards, penaltySideOfBall: penaltyCommittedBy, automaticFirstDown: drawn.automaticFirstDown };                        
                    }

                    //an automatic first down only ever rewards the offended offense, so it is
                    //part of enforcing a defensive flag - never shown for a flag the offense
                    //drew or for one that was declined
                    _penaltyText = ' PENALTY: On the ' + (penaltyCommittedBy === MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE ? 'Defense' : 'Offense') + 
                        ' - ' + drawn.name + ' (' + Math.abs(enforcedYards) + ' YARDS)' + 
                        (drawn.automaticFirstDown && !penaltyDeclined && penaltyCommittedBy === MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE ? ' - AUTOMATIC FIRST DOWN' : '') + 
                        ' - PENALTY ' + (penaltyDeclined ? 'DECLINED' : 'ENFORCED');
                }
            }
        }

        //apply this play's yardage to the field position first so the scoring checks below reflect the new spot of the ball
        if (playSelected !== 'fieldGoal' && playSelected !== 'extraPoint' && playSelected !== 'twoPointConversion') {
            self.yardsTraveled(self.yardsTraveled() + _yards);
        }

        //TOUCHDOWN
        let isTouchdown = false;
        if (!turnover && self.yardsToTouchdown() <= 0 && (playSelected === GAME_PLAY_TYPES.PASS || playSelected === GAME_PLAY_TYPES.RUN)) {
            _playResultText = SCORE_TYPES.TOUCHDOWN.toUpperCase();
            self.pointAttemptTeamId = self.currentTeamWithBall();
            playMaker.addScore(SCORE_TYPES.TOUCHDOWN);
            self.pointAttemptAfterTouchDown(true);
            isTouchdown = true;
        }

        //SAFETY
        if (!turnover && self.yardsToTouchdown() > 100 && (playSelected === GAME_PLAY_TYPES.PASS || playSelected === GAME_PLAY_TYPES.RUN || playSelected === GAME_PLAY_TYPES.THROWAWAY)) {
            _playResultText = SCORE_TYPES.SAFETY.toUpperCase();
            playMaker.addScore(SCORE_TYPES.SAFETY);
            self.isSafety(true);
            self.SetupKickoff();
            isKickoffAlreadySetup = true;
            turnover = true;
        }

        //a short run can be forced out of bounds anywhere short of the goal line, so roll for it once the scoring
        //checks above have resolved (a touchdown already stops the clock, and yardsToFirst() below still holds the
        //pre-play distance to the sticks until DETERMINE DOWN runs)
        let yardsNeededForFirstDown = self.yardsToFirst();
        if (playMaker.rollOutOfBounds(playSelected, _yards, yardsNeededForFirstDown, isTouchdown, isLiveBallTurnover)) {
            isOutOfBounds = true;
            _playResultText = _playResultText + ' - Out of Bounds';
        }

        //Show the penalty text if a penalty occurred - whether it was accepted or declined.
        //One exception: a touchdown replaces the play text wholesale, so a flag declined behind
        //that score (a score already beats it) never gets appended to it - a flag that WAS
        //enforced still shows, so the yardage the score was booked with stays visible
        if (_penaltyText && (isPenalty || !isTouchdown)) {
            _playResultText += _penaltyText;
        }

        //a flag on the defense hands the possession back to the offense - the recovery the
        //defense was about to make is wiped out with the accepted foul
        if (isTurnoverNegatedByPenalty) {
            _playResultText += ' - TURNOVER NEGATED - POSSESSION RETAINED BY OFFENSE';
        }

        //DETERMINE DOWN
        let isTurnoverOnDowns = false;
        let isFirstDown = false;
        if (turnover) {
            self.yardsToFirst(10);
            self.currentDown(1);
        }
        else if (isTouchdown) {
            self.yardsToFirst(10);
            self.currentDown(1);
        }        
        else if (isPenalty && chosenPenalty && !isLossOfDown) {
            //an accepted penalty replays the down at the new spot - it never costs
            //(or earns) a down by itself; a defensive foul that reaches the sticks
            //or carries an automatic first down moves the chains instead
            let committedByDefense = penaltyCommittedBy === MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE;
            
            if (committedByDefense && (chosenPenalty.automaticFirstDown || _yards >= yardsNeededForFirstDown)) {
                self.yardsToFirst(10); //reset yards to first for next set of downs
                self.currentDown(1); //reset to first down
                isFirstDown = true;
            }
            else {
                self.yardsToFirst(yardsNeededForFirstDown - _yards); //replay the same down at the new spot
                //currentDown unchanged - even a 4th-down foul replays 4th down, no turnover, unless isLossOfDown flag is true (e.g. intential grounding)
            }
        }
        else if (_yards >= self.yardsToFirst() && !isLossOfDown && (playSelected === GAME_PLAY_TYPES.PASS || playSelected === GAME_PLAY_TYPES.RUN)) {
            self.yardsToFirst(10); //reset yards to first for next set of downs
            self.currentDown(1); //reset to first down
            isFirstDown = !isTouchdown; //a touchdown is recorded as a score, not a first down
        }
        else {
            if (self.currentDown() === 4) {
                turnover = true;
                isTurnoverOnDowns = true;
            }
            else {
                self.yardsToFirst(self.yardsToFirst() - _yards); //subtract the yards from the current yards to First Down
                self.currentDown(self.currentDown() + 1);  //increment the current Down                
            }
        }

        console.log('YARDS: ' + _yards);
        let isConverted = !turnover && (isFirstDown || isTouchdown);
        let isThirdDownConversion = downAtSnap === 3 && isConverted;
        let isFourthDownConversion = downAtSnap === 4 && isConverted;
        //flag a clock-stopping play (an incompletion or a run out of bounds) explicitly so the game clock logic never has
        //to infer it from the yardage; a live-ball turnover (interception/fumble) means the ball was caught or stripped
        let playResult = new MODULES.Constructors.PlayResult(_yards, _playResultText, turnover, playSelected, isFirstDown, '', (isIncompletePass || isOutOfBounds) && !isLiveBallTurnover, false, false, isThirdDownConversion, isFourthDownConversion);
        playResult.isPenalty = isPenalty;
        playResult.isFumbleLost = isLiveBallTurnover && liveBallTurnoverType === 'FUMBLE';
        playResult.isInterception = isLiveBallTurnover && liveBallTurnoverType === 'INTERCEPTION';
        //accepted fouls and negated recoveries do not credit the defense with a stop
        let isDefensiveStop = !isPenalty && !isTurnoverNegatedByPenalty && !isLiveBallTurnover &&
            !isTouchdown && !isIncompletePass && !isOutOfBounds &&
            (playSelected === GAME_PLAY_TYPES.RUN || playSelected === GAME_PLAY_TYPES.PASS);
        playResult.isSack = isDefensiveStop && playSelected === GAME_PLAY_TYPES.PASS && _negativeYards;
        playResult.isTackle = isDefensiveStop;
        //attach the drawn Penalties-table entry (already resolved to the committing
        //side with enforced post-cap yards) so recordGameStats can attribute it as-is
        if (chosenPenalty) {
            playResult.penalty = chosenPenalty;
        }

        self.SetBallPosition();

        if (isTouchdown)
            $('#home-team-trail, #away-team-trail').css('width', '0px');

        //TURNOVER
        if (turnover) {
            //a recovered fumble or an interception can be taken back the other way: roll the
            //chance of a return for a touchdown first (a pick 6 or a fumble return), since a
            //return that scores never ends in a touchback or at the recovery spot
            let isReturnTouchdown = false;
            if (isLiveBallTurnover) {
                let returnTouchdownChance = liveBallTurnoverType === 'INTERCEPTION'
                    ? MODULES.Constants.INTERCEPTION_RETURN_TOUCHDOWN_CHANCE_PERCENT
                    : MODULES.Constants.FUMBLE_RECOVERY_RETURN_TOUCHDOWN_CHANCE_PERCENT;
                isReturnTouchdown = UTILITIES.getRandomInt(1, 100) <= returnTouchdownChance;
            }

            //a recovery left in an end zone is dead where it happened - either end zone: the
            //ball never comes out, so the recovering team takes over on its own touchback yard
            //line with a fresh set of downs (exactly how a turnover on downs spots the ball)
            let isDefensiveTouchback = isLiveBallTurnover && !isReturnTouchdown &&
                (self.yardsToTouchdown() <= 0 || self.yardsToTouchdown() >= 100);

            //before turning over the ball, record the play of the team turning over the ball
            if (isReturnTouchdown)
                _playResultText += liveBallTurnoverType === 'INTERCEPTION'
                    ? ' - RETURNED FOR A TOUCHDOWN (PICK 6)'
                    : ' - RETURNED FOR A TOUCHDOWN';
            if (isDefensiveTouchback)
                _playResultText += ' - TOUCHBACK';
            else if (!isLiveBallTurnover)
                _playResultText = _playResultText + (isTurnoverOnDowns ? ' - TURNOVER ON DOWNS' : ' Change of Possession');
            playResult.playResultText = _playResultText;
            playResult.isReturnTouchdown = isReturnTouchdown;
            playMaker.recordPlay(playResult);

            //now handle turnover events
            _yards = 0;
            //a safety/2pt conversion above already placed the ball for the next kickoff - don't overwrite it here
            if (isReturnTouchdown) {
                //the return ends in the end zone - the point-after setup re-spots the ball
            }
            else if (isDefensiveTouchback) {
                self.ballSpotStart(MODULES.Constants.TOUCHBACK_YARD_LINE);
            }
            else if (!isKickoffAlreadySetup) {
                self.ballSpotStart(self.yardsToTouchdown());
            }
            if (!isReturnTouchdown)
                self.yardsTraveled(0); //reset yards traveled for possession

            self.ChangePossession();

            if (isReturnTouchdown) {
                //the recovering team scores on the return - the normal point-after flow takes
                //over from here (Make Attempt -> kickoff by the team that just scored)
                self.pointAttemptTeamId = self.currentTeamWithBall();
                playMaker.addScore(SCORE_TYPES.TOUCHDOWN);
                self.pointAttemptAfterTouchDown(true);
                $('#home-team-trail, #away-team-trail').css('width', '0px');
            }
        }

        self.ShowHideSpecialTeamsMenu();

        //on turnovers, this will return the play of the team taking over possession
        return playResult;
    },

    kickoff: function (kickoffPower, kickoffAngle) {
        playMaker.playKickoff(kickoffPower, kickoffAngle);
    },

    playKickoff: function (kickoffPower, kickoffAngle) {
        let kickoffType = getKickoffType();
        //the outcome is resolved first, then each play result carries whether the ball went dead
        //with the clock stopped - so recordTimeOfPossession never restarts a stopped clock here
        self.StopCounter();

        let _yards = convertKickoffPowerToYards(kickoffType, kickoffPower, kickoffAngle);
        let recordedKickYards = _yards;
        let _returnYards = 0;
        let _kickoffResultText = UTILITIES.splitAndTitleCase(kickoffType);
        let ballKickOffSpot = MODULES.Constants.KICKOFF_SPOT; //set ball Spot Start at 35 yard line        
        let isTouchback = false; //flag to determine when touchback occurs
        let isPenalty = false; //flag to determine when there is a penalty on the kickoff
        let isPuntBlocked = false;
        let isMuffedPunt = false;
        let isOnsideRecoveredByKickingTeam = false;
        let isReturnTypeKickoff = kickoffType === KICKOFF_TYPES.KICKOFF || kickoffType === KICKOFF_TYPES.ONSIDE || kickoffType === KICKOFF_TYPES.PUNT || kickoffType === KICKOFF_TYPES.SAFETY;
        let chanceOfBlock = UTILITIES.getRandomInt(1, 100); //random number used for determining a chance of a block for kicks that can be blocked

        console.log('kickoffPower: %s, kickoffAngle: %s', kickoffPower, kickoffAngle);

        //determine spot of kick off
        if (self.isPunt()) {
            ballKickOffSpot = 100 - self.yardsToTouchdown();
        }
        else if (self.isFieldGoal()) {
            ballKickOffSpot = self.currentBallSpot();
        }
        if (self.isSafety()) {
            ballKickOffSpot = MODULES.Constants.SAFETY_KICKOFF_SPOT;
        }
        if (self.isExtraPointKick()) {
            ballKickOffSpot = MODULES.Constants.EXTRA_POINT_KICK_SPOT;
        }

        let totalMaxKickWithoutTouchback = 100 - ballKickOffSpot; //variable used in calculations below for determining max return yards etc.
        let touchbackNoReturn = totalMaxKickWithoutTouchback + 11; //total yards that a kick can be made with no possibility of return - ball is kicked through the end zone 
        //(11 yards + distance to end - zone from ball kick off spot = 100 - kickoffspot + 11)

        console.log('BEGINNING Kickoff Yards: %s, totalMaxKickWithoutTouchback: %s, BALL KICK OFF SPOT: %s', _yards, totalMaxKickWithoutTouchback, ballKickOffSpot);

        //if it's the first quarter, the team receiving should be set to the currentTeam with the ball
        let receivingTeam = self.awayTeamID();
        let kickingTeam = self.homeTeamID();
        let teamWithBallBeforeKick = self.currentTeamWithBall();
        let isBeginningOfHalfKickoff = self.isBeginningOfHalf && (kickoffType === KICKOFF_TYPES.KICKOFF || kickoffType === KICKOFF_TYPES.ONSIDE);
        let isFieldGoalGood = false;
        let isExtraPointGood = false;
        if (kickoffType === KICKOFF_TYPES.EXTRAPOINT && self.pointAttemptTeamId) {
            teamWithBallBeforeKick = self.pointAttemptTeamId;
            self.currentTeamWithBall(teamWithBallBeforeKick);
        }

        if (kickoffType === KICKOFF_TYPES.EXTRAPOINT || kickoffType === KICKOFF_TYPES.FIELDGOAL) {
            kickingTeam = teamWithBallBeforeKick;
            receivingTeam = kickingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        }
        else if (kickoffType === KICKOFF_TYPES.PUNT) {
            kickingTeam = teamWithBallBeforeKick;
            receivingTeam = kickingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        }

        if (isBeginningOfHalfKickoff) {
            receivingTeam = self.periodKickoffReceivingTeam || self.teamReceivingInitialKickoff();
            kickingTeam = receivingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        }
        else if (kickoffType === KICKOFF_TYPES.KICKOFF || kickoffType === KICKOFF_TYPES.ONSIDE || kickoffType === KICKOFF_TYPES.SAFETY) {
            if (self.currentTeamWithBall() === self.homeTeamID()) {
                receivingTeam = self.homeTeamID();
                kickingTeam = self.awayTeamID();
            }
        }

        if (isBeginningOfHalfKickoff) {
            self.isBeginningOfHalf = false;
            self.periodKickoffReceivingTeam = 0;
        }

        if (kickoffType === KICKOFF_TYPES.ONSIDE) {
            let onsideSuccessful = false;

            //onside kick must have power greater than 25 and a sharp angle, less than 21 or greater than 79
            if (kickoffPower >= 25 && (kickoffAngle <= 20 || kickoffAngle >= 80)) {
                onsideSuccessful = true;
            }
            else {
                onsideSuccessful = false;
            }

            if (onsideSuccessful) {
                _yards = UTILITIES.getRandomInt(10, 20); //ball at least has to travel 10 yards, but has a chance of traveling 20

                if (UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.ONSIDE_RECOVERY_CHANCE_PERCENT) {
                    isOnsideRecoveredByKickingTeam = true;
                    receivingTeam = kickingTeam; //essentially a turnover
                }
                else {
                    //team return yards:
                    if (UTILITIES.getRandomInt(1, 100) <= 5) {
                        _returnYards = UTILITIES.getRandomInt(1, 10); //small chance of returning for 1-10 yards
                    }
                    else
                        _returnYards = 0;
                }
            }
            else {
                //unsuccessful onside kick, receiving team gets ball, either because ball didn't travel far enough (penalty) or they fielded the ball and returned it
                if (kickoffPower < 25) {
                    _yards = 35; //mark spot at opposing teams 35 for penalty
                    _kickoffResultText += ' Unsuccessful - Ball did not travel proper distance.';
                    isPenalty = true;
                }
                else if (kickoffAngle > 20 || kickoffAngle < 80) {
                    _returnYards = UTILITIES.getRandomInt(1, _yards + ballKickOffSpot); //ball can easily be returned for touchdown since it's essentially a normal kickoff
                    _kickoffResultText += ' Unsuccessful - Receiving team made a return.';
                }
                else {
                    _yards = 35; //mark spot at opposing teams 35 for penalty
                    _kickoffResultText += ' Unsuccessful - Ball went out of bounds.';
                    isPenalty = true;
                }
            }
        }
        else if (kickoffType === KICKOFF_TYPES.EXTRAPOINT || kickoffType === KICKOFF_TYPES.FIELDGOAL) {
            //Field goals and extra points have a very small chance of being blocked.
            let isBlocked = chanceOfBlock <= 2;
            let distanceToGoalPosts = kickoffType === KICKOFF_TYPES.FIELDGOAL
                ? self.yardsToTouchdown() + MODULES.Constants.END_ZONE_YARDS
                : ballKickOffSpot + MODULES.Constants.END_ZONE_YARDS;
            if (kickoffType === KICKOFF_TYPES.FIELDGOAL)
                recordedKickYards = distanceToGoalPosts;
            let isGoodKick = _yards >= distanceToGoalPosts;

            if (!isBlocked && isGoodKick) {
                _kickoffResultText += ' GOOD';
                playMaker.addScore(kickoffType);
                if (kickoffType === KICKOFF_TYPES.FIELDGOAL)
                    isFieldGoalGood = true;
                else if (kickoffType === KICKOFF_TYPES.EXTRAPOINT)
                    isExtraPointGood = true;
            }
            else if (isBlocked) {
                _kickoffResultText += ' Blocked';
            }
            else {
                _kickoffResultText += ' NO GOOD';
            }

            if (kickoffType === KICKOFF_TYPES.FIELDGOAL && (isBlocked || !isGoodKick)) {
                playMaker.handleFailedFieldGoal(_kickoffResultText, isBlocked, recordedKickYards);
                return;
            }

            if (kickoffType === KICKOFF_TYPES.EXTRAPOINT && isBlocked) {
                playMaker.handleBlockedExtraPoint(_kickoffResultText);
                return;
            }
        }
        else {
            //Normal Kickoff, Punt, Safety
            console.log('HANDLE NORMAL KICKOFF/PUNT/SAFETY');
            if (chanceOfBlock <= MODULES.Constants.PUNT_BLOCK_CHANCE_PERCENT && kickoffType === KICKOFF_TYPES.PUNT) {
                isPuntBlocked = true;
                _kickoffResultText += ' Blocked';
                _yards = UTILITIES.getRandomInt(0, Math.min(10, totalMaxKickWithoutTouchback));
                _returnYards = UTILITIES.getRandomInt(0, Math.min(40, ballKickOffSpot + _yards));
            }
            else {
                //handle normal kicks and touchback logic
                //if angle is extreme, no matter what the power is, the ball will go out of bounds: (only for safety kicks and normal kickoffs
                if ((kickoffAngle <= 20 || kickoffAngle >= 80) && (kickoffType === KICKOFF_TYPES.SAFETY || kickoffType === KICKOFF_TYPES.KICKOFF)) {
                    _yards = 35; //mark spot at opposing teams 35 for penalty
                    _kickoffResultText += ' Penalty - Ball kicked out of bounds.';
                    isPenalty = true;
                }
                else if (_yards >= touchbackNoReturn) {
                    isTouchback = true; //ball is kicked out of bounds behind end zone, so no chance of return
                }
                else {
                    //get random int to determine if team runs it out of end zone
                    console.log('Kickoff Yards: %s, totalMaxKickWithoutTouchback: %s', _yards, totalMaxKickWithoutTouchback);
                    if (_yards >= totalMaxKickWithoutTouchback) {
                        if (UTILITIES.getRandomInt(1, 100) >= 85) {
                            let minYards = _yards - totalMaxKickWithoutTouchback;
                            let maxYards = 40;
                            let chanceOfBigReturn = UTILITIES.getRandomInt(1, 100);
                            console.log('Chance of big return: %s, Minimum Return Yards: %s, Maximum Return Yards: %s', chanceOfBigReturn, minYards, maxYards);

                            //chance of big return; There is a small chance the ball will be returned, but most likely result will be a touchback
                            if (chanceOfBigReturn >= 90) {
                                maxYards = _yards + ballKickOffSpot;
                                //receiving team will at least run the ball out of the end-zone if they "decide" to return (yards kicked - 65 (total max kick for goal line reception)
                                _returnYards = UTILITIES.getRandomInt(minYards, maxYards);
                            }
                            else { //bigger chance of just a 40yd return.
                                _returnYards = UTILITIES.getRandomInt(minYards, maxYards); //more likely chance only allows for return of 40 yards
                            }
                        } else {
                            isTouchback = true;
                        }
                    }
                    else {
                        console.log('Chance of normal return, Minimum Return Yards: %s, Maximum Return Yards: %s', 1, _yards + ballKickOffSpot);
                        _returnYards = UTILITIES.getRandomInt(1, _yards + ballKickOffSpot); //ball is most likely going to be returned on a normal kickoff under 65 yards
                    }
                }
            }
        }

        if (kickoffType === KICKOFF_TYPES.PUNT && !isPuntBlocked && !isTouchback && !isPenalty &&
            UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.PUNT_MUFF_CHANCE_PERCENT) {
            isMuffedPunt = true;
            _returnYards = 0;
        }

        //self.currentTeamWithBall(receivingTeam); //this will be the team running or getting a touchback.

        console.log('Kickoff type: %s, Kickoff distance: %s, kickoff return: %s, TeamID With Ball: %s', kickoffType, _yards, _returnYards, receivingTeam);        

        //create a play result and record it in the play history
        //a touchback or a kick out of bounds never puts the ball in play, so it consumes no play time at all.
        //a recovered onside kick or a muffled punt is different - the ball was live and returned, so that time counts.
        let kickResultStopsClock = isTouchback || isPenalty || isOnsideRecoveredByKickingTeam || isMuffedPunt;
        let kickResultNoPlayTime = isTouchback || isPenalty;
        let isFieldGoalAttempt = kickoffType === KICKOFF_TYPES.FIELDGOAL;
        let isExtraPointAttempt = kickoffType === KICKOFF_TYPES.EXTRAPOINT;
        let kickoffResult = new MODULES.Constructors.PlayResult(recordedKickYards, _kickoffResultText, false, kickoffType, false, '', false, kickResultStopsClock, kickResultNoPlayTime, false, false, isFieldGoalAttempt, isFieldGoalGood, false, isExtraPointAttempt, isExtraPointGood);

        //record/show play results       
        self.currentTeamWithBall(kickingTeam); //set current team with ball to kickoff team briefly to record the correct team name in the history
        if (kickoffType === KICKOFF_TYPES.KICKOFF || kickoffType === KICKOFF_TYPES.ONSIDE || kickoffType === KICKOFF_TYPES.SAFETY) {
            self.ballSpotStart(ballKickOffSpot);
            self.yardsTraveled(0);
        }
        playMaker.recordPlay(kickoffResult);

        // show alert for kickoff penalty
        if (isPenalty) {
            self.ShowGameAlert(_kickoffResultText, {title: 'Kickoff Penalty',tone: 'penalty'});
        }

        //show return of kick (if any), but only for kicks that allow for returns
        if (isReturnTypeKickoff) {
            let _returnPlayText = isOnsideRecoveredByKickingTeam ? 'Onside Kick Recovered by Kicking Team' :
                isPuntBlocked ? 'Blocked Punt Return' : kickoffType === KICKOFF_TYPES.PUNT ? 'Punt Return' : 'Kickoff Return';
            let returnDisplayText = '';
            let isReturnTouchdown = false;
            let newFieldPosition = 0;

            //Handle new spot of ball
            if (isTouchback || isPenalty) {
                if (isTouchback) {
                    _returnPlayText += ' - TOUCHBACK';
                    //set ball at the appropriate yard line when a touchback occurs
                    _yards = MODULES.Constants.TOUCHBACK_YARD_LINE;
                    returnDisplayText = 'TOUCHBACK - the ball will be placed on the ' + _yards + ' yard line';
                }
                self.ballSpotStart(_yards);
            }
            else if (isOnsideRecoveredByKickingTeam) {
                newFieldPosition = Math.min(ballKickOffSpot + _yards, 100);
                self.ballSpotStart(newFieldPosition);
            }
            else {
                //distance from the receiving team's own goal line: how far the kick traveled past the kick spot, minus the return yards
                newFieldPosition = 100 - (ballKickOffSpot + _yards) + _returnYards;
                console.log('NEW FIELD POSITION: %s', newFieldPosition);

                if (!isMuffedPunt && newFieldPosition >= 100) {
                    newFieldPosition = 100;
                    isReturnTouchdown = true;
                    _returnPlayText += ' TOUCHDOWN';
                }

                newFieldPosition = Math.max(0, Math.min(newFieldPosition, 100));
                self.ballSpotStart(newFieldPosition);
            }

            if (isMuffedPunt)
                _returnPlayText += ' - MUFFED, RECOVERED BY KICKING TEAM';

            //the receiving team starts a fresh set of downs at the new spot of the ball
            self.yardsTraveled(0);
            self.yardsToFirst(10);
            self.currentDown(1);
            self.playCountForPossession(1);
            self.timeOfPossession(0);

            //create a play result and record it in the play history
            let returnResult = new MODULES.Constructors.PlayResult(_returnYards, _returnPlayText, isMuffedPunt, '', false, returnDisplayText, false, kickResultStopsClock, kickResultNoPlayTime);
            returnResult.isFumbleLost = isMuffedPunt;
            self.currentTeamWithBall(receivingTeam); //set back to receiving team for proper team in play history

            if (isReturnTouchdown) {
                self.pointAttemptTeamId = receivingTeam;
                playMaker.addScore(SCORE_TYPES.TOUCHDOWN);
                self.pointAttemptAfterTouchDown(true);
                $('#home-team-trail, #away-team-trail').css('width', '0px');
            }

            playMaker.recordPlay(returnResult);

            if (isMuffedPunt) {
                self.currentTeamWithBall(kickingTeam);
                self.ballSpotStart(100 - newFieldPosition);
                self.yardsTraveled(0);
            }
        }

        //set the new position of the ball
        self.SetBallPosition();

        //setup for next kickoff
        playMaker.resetKickoffFlags(kickoffType);

        //if it's an extrapoint or fieldgoal, we need to kick the ball off after the attempt:
        if (!isReturnTypeKickoff) {
            self.yardsToFirst(10); //reset yards to first for next set of downs
            self.currentDown(1); //reset to first down
            self.isKickoff(true);
            self.currentTeamWithBall(receivingTeam);
            self.SetupKickoff();

            if (kickoffType === KICKOFF_TYPES.EXTRAPOINT)
                self.CompleteQuarterAfterTry();
        }
    },

    resetKickoffFlags: function (kickoffType) {
        self.showKickoffControls(false);

        if (kickoffType === KICKOFF_TYPES.KICKOFF || kickoffType === KICKOFF_TYPES.ONSIDE)
            self.isKickoff(false);
        else if (kickoffType === KICKOFF_TYPES.EXTRAPOINT)
            self.isExtraPointKick(false);
        else if (kickoffType === KICKOFF_TYPES.SAFETY)
            self.isSafety(false);
        else if (kickoffType === KICKOFF_TYPES.FIELDGOAL)
            self.isFieldGoal(false);
        else if (kickoffType === KICKOFF_TYPES.PUNT)
            self.isPunt(false);
    },

    //A missed or blocked field goal gives the defense a new drive at the physical spot of the kick.
    handleFailedFieldGoal: function (kickResultText, isBlocked, kickYards) {
        let attemptingTeam = self.currentTeamWithBall();
        let defensiveTeam = attemptingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        let kickResult = new MODULES.Constructors.PlayResult(kickYards, kickResultText, true, GAME_PLAY_TYPES.FIELDGOAL, false, '', false, false, false, false, false, true, false);

        playMaker.recordPlay(kickResult);
        playMaker.resetKickoffFlags(KICKOFF_TYPES.FIELDGOAL);
        self.ballSpotStart(self.yardsToTouchdown());
        self.yardsTraveled(0);
        self.ChangePossession();

        if (isBlocked && UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.BLOCKED_FIELD_GOAL_RETURN_CHANCE_PERCENT) {
            let recoveryYardsBehindLine = UTILITIES.getRandomInt(0, 10);
            let recoverySpot = Math.min(self.ballSpotStart() + recoveryYardsBehindLine, 100);
            self.ballSpotStart(recoverySpot);

            let isReturnTouchdown = UTILITIES.getRandomInt(1, 100) <= MODULES.Constants.BLOCKED_FIELD_GOAL_TOUCHDOWN_CHANCE_PERCENT;
            let returnYards = isReturnTouchdown ? self.yardsToTouchdown() : UTILITIES.getRandomInt(1, Math.max(1, Math.min(30, self.yardsToTouchdown())));
            let returnText = 'Blocked Field Goal Recovered ' + recoveryYardsBehindLine + ' Yards Behind the Line - Return';

            self.yardsTraveled(returnYards);

            if (isReturnTouchdown) {
                returnText += ' TOUCHDOWN';
                self.pointAttemptTeamId = defensiveTeam;
                playMaker.addScore(SCORE_TYPES.TOUCHDOWN);
                self.pointAttemptAfterTouchDown(true);
                $('#home-team-trail, #away-team-trail').css('width', '0px');
            }

            playMaker.recordPlay(new MODULES.Constructors.PlayResult(returnYards, returnText, false, GAME_PLAY_TYPES.FIELDGOAL));
            self.SetBallPosition();
            return;
        }

        self.currentTeamWithBall(defensiveTeam);
        self.SetBallPosition();
    },

    //A blocked extra point may be returned for two points; no extra point follows the return score.
    handleBlockedExtraPoint: function (kickResultText) {
        let attemptingTeam = self.currentTeamWithBall();
        let defensiveTeam = attemptingTeam === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
        let kickResult = new MODULES.Constructors.PlayResult(0, kickResultText, true, GAME_PLAY_TYPES.EXTRAPOINT);

        playMaker.recordPlay(kickResult);

        if (UTILITIES.getRandomInt(1, 100) === 1) {
            self.currentTeamWithBall(defensiveTeam);
            playMaker.addScore(SCORE_TYPES.TWOPOINTCONVERSION);
            playMaker.recordPlay(new MODULES.Constructors.PlayResult(0, 'Blocked Extra Point Return for 2 Points', false, GAME_PLAY_TYPES.EXTRAPOINT));

            //The scoring defense receives the ensuing kickoff after a returned blocked extra point.
            self.currentTeamWithBall(defensiveTeam);
        }
        else {
            self.currentTeamWithBall(attemptingTeam);
        }

        self.isExtraPointKick(false);
        self.isKickoff(true);
        self.SetupKickoff();
        self.CompleteQuarterAfterTry();
    },

    //the offense spikes the ball (intentional incomplete pass) to stop the clock, at the cost of a down
    spike: function () {
        self.playCountForPossession(self.playCountForPossession() + 1);
        self.consecutiveDelayOfGamePenalties(0); //the ball was legally snapped, so the delay of game streak is broken

        let spikeYards = -MODULES.Constants.SPIKE_YARDS_LOST;
        let playResultText = 'Spiked the ball to stop the clock - Incomplete';
        let turnover = self.currentDown() === 4;

        self.yardsTraveled(self.yardsTraveled() + spikeYards); //spiking the ball costs 2 yards
        self.yardsToFirst(self.yardsToFirst() - spikeYards); //the lost yards are added to the distance needed for a first down

        if (self.yardsToTouchdown() > 100) {
            playResultText = 'SAFETY - Spike in Own End Zone';
            let safetyResult = new MODULES.Constructors.PlayResult(spikeYards, playResultText, true, GAME_PLAY_TYPES.SPIKE);

            playMaker.addScore(SCORE_TYPES.SAFETY);
            playMaker.recordPlay(safetyResult);

            self.yardsTraveled(0);
            self.yardsToFirst(10);
            self.currentDown(1);
            self.isSafety(true);
            self.SetupKickoff();
            self.ChangePossession();
            self.ShowHideSpecialTeamsMenu();
            return;
        }

        if (!turnover)
            self.currentDown(self.currentDown() + 1);

        let playResult = new MODULES.Constructors.PlayResult(spikeYards, playResultText, turnover, GAME_PLAY_TYPES.SPIKE);        

        self.SetBallPosition();

        if (turnover) {
            playResult.playResultText = playResultText + ' Change of Possession';
            playMaker.recordPlay(playResult);
            self.ballSpotStart(self.yardsToTouchdown());
            self.yardsTraveled(0);
            self.ChangePossession();
        }
        else {
            playMaker.recordPlay(playResult);
        }

        self.StopCounter(); //a spike stops the main game clock until the next snap

        self.ShowHideSpecialTeamsMenu();

        playMaker.ShowPlayResultAlerts(playResult);
    },

    applyOffensivePenaltyYards: function (penaltyYards) {
        let appliedPenaltyYards = playMaker.getCappedOffensivePenaltyYards(penaltyYards);

        self.yardsTraveled(self.yardsTraveled() - appliedPenaltyYards);
        self.yardsToFirst(self.yardsToFirst() + appliedPenaltyYards);

        return appliedPenaltyYards;
    },

    //half-the-distance rule shared by dead-ball flags (delay of game) and live
    //in-play offensive fouls - a pure calculation so getPlayResult can cap the
    //penalty before folding it into _yards without touching field position twice
    getCappedOffensivePenaltyYards: function (penaltyYards) {
        let distanceToOwnGoal = 100 - self.yardsToTouchdown();
        let appliedPenaltyYards = penaltyYards;

        if (penaltyYards >= distanceToOwnGoal) {
            appliedPenaltyYards = Math.min(Math.ceil(distanceToOwnGoal / 2), Math.max(distanceToOwnGoal - 1, 0));
        }

        return appliedPenaltyYards;
    },

    getPenaltyText: function (appliedPenaltyYards, fullPenaltyYards) {
        if (appliedPenaltyYards === 0)
            return 'No Yardage - Ball at the 1 Yard Line';

        return appliedPenaltyYards === fullPenaltyYards ? fullPenaltyYards + ' Yard Penalty' : appliedPenaltyYards + ' Yard Half-the-Distance Penalty';
    },

    //single lookup for the Penalties table so flag yardage lives in one place (game.variables.js)
    getPenaltyByName: function (name) {
        return ((MODULES.GameVariables.Penalties || []).filter(function (p) { return p.name === name; }))[0] || null;
    },

    //the play clock expired before the snap - whistle the play dead and assess a 5 yard delay of game penalty
    delayOfGamePenalty: function () {
        if (self.gameOver() || self.showKickoffControls() || self.pointAttemptAfterTouchDown())
            return;

        self.hasRolled(false); //whistle dead - any play in progress before the clock expired does not count
        $('#diceValues').empty();

        let offendingTeam = self.currentTeamWithBall();
        let offendingTeamInfo = HELPERS.getTeamInfo(offendingTeam);;
        self.consecutiveDelayOfGamePenalties(self.consecutiveDelayOfGamePenalties() + 1);

        //REPEATED VIOLATIONS: an endless loop of delay of game penalties is treated as unsportsmanlike conduct, and ultimately a forfeit
        if (self.consecutiveDelayOfGamePenalties() >= MODULES.Constants.MAX_CONSECUTIVE_DELAY_OF_GAME_PENALTIES) {
            playMaker.forfeitGame(offendingTeam);
            return;
        }

        self.playCountForPossession(self.playCountForPossession() + 1);
        //dead-ball flag yardage comes from the Penalties table - the constant only backstops a missing entry
        let delayEntry = playMaker.getPenaltyByName('Delay of Game');
        let fullDelayYards = delayEntry ? delayEntry.yards : (MODULES.Constants.DELAY_OF_GAME_PENALTY_YARDS || 5);
        let penaltyYards = playMaker.applyOffensivePenaltyYards(fullDelayYards);
        let delayPenaltyText = playMaker.getPenaltyText(penaltyYards, fullDelayYards);
        let penaltyText = 'Delay of Game - ' + delayPenaltyText;
        let penaltyCount = 1;


        if (self.consecutiveDelayOfGamePenalties() === 2) {
            //a second straight delay of game is also assessed as unsportsmanlike conduct, by name from the table
            let unsportsmanlikeEntry = playMaker.getPenaltyByName('Unsportsmanlike Conduct');
            let fullUnsportsmanlikeYards = unsportsmanlikeEntry ? unsportsmanlikeEntry.yards : (MODULES.Constants.UNSPORTSMANLIKE_CONDUCT_PENALTY_YARDS || 15); //table is the source of truth; CONSTANT backstops a missing entry
            let unsportsmanlikePenaltyYards = playMaker.applyOffensivePenaltyYards(fullUnsportsmanlikeYards);
            let unsportsmanlikePenaltyText = playMaker.getPenaltyText(unsportsmanlikePenaltyYards, fullUnsportsmanlikeYards);
            penaltyYards += unsportsmanlikePenaltyYards;
            penaltyText += ' + Unsportsmanlike Conduct - ' + unsportsmanlikePenaltyText;
            penaltyCount = 2; //two flags were thrown on the one dead-ball whistle
            self.ShowGameAlert('DELAY OF GAME - repeated violation! ' + unsportsmanlikePenaltyText + ' for unsportsmanlike conduct has been assessed. One more delay of game will result in a forfeit.', {
                title: 'Delay of Game - Unsportsmanlike Conduct',
                tone: 'warning'
            });
        }
        else {
            self.ShowGameAlert('DELAY OF GAME - the ' + offendingTeamInfo.teamName() + ' offense failed to snap the ball in time. ' + delayPenaltyText + '.', {
                title: 'Delay of Game',
                tone: 'penalty'
            });
        }

        self.SetBallPosition();

        //dead-ball flag: whistle blew before the snap, so there is no run/pass play type -
        //the isPenalty flag plus the attached Penalties-table entry carry the attribution
        let delayPenalty = { name: 'Delay of Game', yards: penaltyYards, penaltySideOfBall: MODULES.PENALTY_SIDE_OF_BALL_TYPES.OFFENSE, automaticFirstDown: false };
        let playResult = new MODULES.Constructors.PlayResult(-penaltyYards, penaltyText, false, '', false, '', false, false, false, false, false, false, false, true);
        playResult.penalty = delayPenalty;
        playResult.penaltyCount = penaltyCount;
        playMaker.recordPlay(playResult);
    },

    //the offending team's repeated delay of game violations are ruled an unfair act, ending the game in a forfeit
    forfeitGame: function (offendingTeamId) {
        self.StopCounter();
        self.StopPlayClock();
        self.gameOver(true);

        let winningTeam = offendingTeamId === self.homeTeamID() ? self.awayTeamInfo() : self.homeTeamInfo();
        let offendingTeamInfo = HELPERS.getTeamInfo(offendingTeamId);

        // When a team forfeits, the winning team is awarded the game, winning by 2-0, regardless of the current score.
        self.homeTeamScore(0);
        self.awayTeamScore(0);
        if (winningTeam.teamId === self.homeTeamID()) {
            self.homeTeamScore(2);
        } else {
            self.awayTeamScore(2);
        }

        // Reset the box score for each team. gameBoxScore holds exactly one record per team (home and away),
        // so writing one entry per iteration = one entry per team.
        // NOTE: we write the records directly instead of calling self.UpdateBoxScore(), because UpdateBoxScore()
        // rebuilds each quarter from the live quarter plus homeTeamScore()/awayTeamScore() and would immediately
        // undo this reset (it would drop the awarded 2 points into whichever quarter is currently in progress).
        if (self.gameBoxScore().length === 0)
            self.InitializeBoxScore();

        let boxScoreEntries = self.gameBoxScore();
        for (let i = 0; i < boxScoreEntries.length; i++) {
            let entry = boxScoreEntries[i];
            entry.firstQuarterScore = 0;
            entry.secondQuarterScore = 0;
            entry.thirdQuarterScore = 0;
            entry.fourthQuarterScore = 0;
            entry.overtimeScore = 0;
            entry.totalScore = entry.teamId === self.homeTeamID() ? self.homeTeamScore() : self.awayTeamScore();
            self.gameBoxScore.refresh(entry);
        }

        sim.addCompletedGameToHistory();

        self.ShowGameAlert('FORFEIT - ' + offendingTeamInfo.teamName() + ' repeatedly failed to snap the ball in time. ' +
            'Officials have ruled this an unfair act, and the game is awarded to ' + winningTeam.teamName() + ' by forfeit.', {
            title: 'Game Forfeited',
            tone: 'forfeit'
        });
    },

    recordTimeOfPossession: function (typeOfPlay, yards, isTurnover, stopsGameClock, deadBallStopsClock, noPlayTime, isPenalty = false) {
        if (typeOfPlay === GAME_PLAY_TYPES.TWOPOINTCONVERSION || typeOfPlay === KICKOFF_TYPES.EXTRAPOINT) {
            self.timeOfPossession(0);
            self.StopCounter();
            self.StopPlayClock();
            return;
        }

        let simulatedPlaySeconds = 0; //seconds the play itself consumes; used to skip the game clock ahead
        let nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_NORMAL; //40s, unless the clock was stopped by this play
        //stopsGameClock is supplied by the caller (getPlayResult) so a completion that gains zero yards is not mistaken for an incompletion
        //SOURCE: https://www.teamrankings.com/nfl/stat/average-time-of-possession-net-of-ot

        if (typeOfPlay === GAME_PLAY_TYPES.RUN) {
            //huddle/play clock plus time for the run itself, roughly 1-2 minutes from play call to the whistle
            simulatedPlaySeconds = 30 + Math.max(Math.round(yards / 2), 0);
        }
        else if (typeOfPlay === GAME_PLAY_TYPES.SPIKE) {
            //a spike is the quickest snap in football - the ball is killed straight into the ground to stop
            //the clock - so it burns only a couple of seconds, far less than an incompletion or a completed
            //pass, and it never carries a chain-crew delay (the chains do not move on a spike)
            simulatedPlaySeconds = 2;
            nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_SHORT;
        }
        else if (typeOfPlay === GAME_PLAY_TYPES.PASS) {
            //an incomplete pass stops the clock almost immediately and shortens the next play clock
            //(only an incompletion stops the clock on a pass, so stopsGameClock is reliable here)
            if (stopsGameClock) {
                simulatedPlaySeconds = 4;
                nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_SHORT;
            }
            else {
                simulatedPlaySeconds = 25 + Math.max(Math.round(yards / 5), 0);
            }
        }
        else if (isPenalty && (typeOfPlay === '' || typeOfPlay === undefined || typeOfPlay === null)) {
            simulatedPlaySeconds = 0; //whistle blown before the snap - no game clock run-off
            nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_SHORT;
        }
        else if (noPlayTime) {
            //a kickout or a touchback never puts the ball in play, so it burns no play time at all
            simulatedPlaySeconds = 0;
            nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_SHORT;
        }
        else {
            simulatedPlaySeconds = 10; //kickoffs, returns, and other special teams plays
            nextPlayClockSeconds = MODULES.Constants.PLAY_CLOCK_SHORT;

            //a return (empty play type) also burns the time the returner spends running the ball back
            if (typeOfPlay === '')
                simulatedPlaySeconds += Math.max(Math.round(yards / 2), 0);
        }

        //the game clock stops on a turnover, on a spike (its whole purpose, in any quarter), on a clock-stopping
        //play (an incomplete pass or a run out of bounds) in the 4th quarter (or overtime), and on any special
        //teams play that went dead with the clock stopped (deadBallStopsClock - a touchback, a kickoff penalty,
        //a recovered onside kick, or a muffled punt) - so the offense cannot keep the clock moving, and it stays
        //stopped until the next snap. In the 1st-3rd quarters incompletions and runs out of bounds leave the clock
        //running, but the chain crew delay is charged.
        let leaveClockStopped = isTurnover || deadBallStopsClock || typeOfPlay === GAME_PLAY_TYPES.SPIKE || (stopsGameClock && self.currentQuarter() >= 4);
        if (stopsGameClock && self.currentQuarter() < 4)
            simulatedPlaySeconds += MODULES.Constants.CHAIN_CREW_DELAY_SECONDS;

        //seconds that already ran off the game clock while this play was being called and run - they belong
        //to this play's time of possession too, and must not be skipped again by AdvanceTime below
        let elapsedClockSeconds = Math.max(self.elapsedTime() - self.elapsedTimeAtLastPlay, 0);
        let timeSpentWithBall = simulatedPlaySeconds + elapsedClockSeconds;

        console.log('TIME SPENT WITH BALL THIS PLAY: %s seconds', timeSpentWithBall);

        self.timeOfPossession(timeSpentWithBall); //record time of possession in seconds

        //resume the game clock at the snap (e.g. after a timeout), then skip the clock ahead realistically for this play
        if (!self.isRunning() && !self.pointAttemptAfterTouchDown())
            self.StartCounter();

        //only skip ahead by the simulated portion - the real ticks already came off the clock above.
        //defer any quarter/two-minute stoppages crossed by this time until the play is fully displayed below.
        //a play that consumed no simulated seconds (a touchback or a kick out of bounds) skips this entirely.
        if (simulatedPlaySeconds > 0) {
            self.deferPeriodAlerts = true;
            try {
                self.AdvanceTime(simulatedPlaySeconds);
            }
            finally {
                self.deferPeriodAlerts = false;
            }
        }

        //remember where the clock sits so the next play only counts its own ticks
        self.elapsedTimeAtLastPlay = self.elapsedTime();

        if (self.pointAttemptAfterTouchDown()) {
            self.StopCounter();
            self.StopPlayClock();
        }
        else {
            self.StartPlayClock(nextPlayClockSeconds);

            //leave the game clock stopped until the next snap after a turnover or a late-game clock-stopping play
            if (leaveClockStopped)
                self.StopCounter();
        }
    },

    //announces any quarter/two-minute stoppage the just-finished play crossed, after that play's
    //result and time are already displayed and logged - never before the play is finished
    completePlayPeriodAlerts: function () {
        if (self.gameOver() || self.quarterEndPendingAfterTry)
            return;

        self.CheckTwoMinuteWarning();
        self.CompletePendingPeriodAlerts();
    },

    recordPlay: function (thisPlaysResult) {
        let team = HELPERS.getTeamInfo(self.currentTeamWithBall()); //get the current team making the play
        let pluralizer = 's';

        self.lastTimeoutTeam(0); //a completed play clears the "no consecutive timeouts" restriction

        if (thisPlaysResult.yards === 1 || thisPlaysResult.yards === -1)
            pluralizer = '';

        let yardsText = thisPlaysResult.yards.toString() + " Yard" + pluralizer;
        console.log('This Play:' + thisPlaysResult.playResultText + ' by the ' + team.teamName() + ' for ' + yardsText);

        //RECORD TIME OF POSSESSION (before logging, so the play history shows this play's time)
        //a dead-ball penalty (whistle before the snap, empty play type) burns no game clock
        this.recordTimeOfPossession(thisPlaysResult.playType, thisPlaysResult.yards, thisPlaysResult.isTurnover, thisPlaysResult.stopsGameClock, thisPlaysResult.deadBallStopsClock, thisPlaysResult.noPlayTime, thisPlaysResult.isPenalty);

        //MODULES.Constructors.PlayHistory: teamId, teamName, down, playCount, playYards, playResult, ballSpot, quarter, timeOfPossession
        self.AddPlayHistory(new MODULES.Constructors.PlayHistory(self.teamPlayHistory().length + 1, self.currentTeamWithBall(),
            team.teamName(),
            HELPERS.getDownText(self.currentDown(), self.yardsToFirst()),
            self.playCountForPossession(),
            yardsText,
            thisPlaysResult.playResultText,
            HELPERS.getYardText(), //Spot of Ball text in Play History
            self.currentQuarter(),
            self.timeOfPossession(),
            self.homeTeamScore() + ' - ' + self.awayTeamScore(),
            self.remainingTimeDisplay()));

        let displayText = thisPlaysResult.displayText || thisPlaysResult.playResultText + ' for ' + thisPlaysResult.yards.toString() + ' Yard' + pluralizer;
        playMaker.display(displayText, team);

        //now record stats for this play
        this.recordGameStats(team, thisPlaysResult);        

        //the play is fully displayed and logged now, so announce any quarter/two-minute stoppage it crossed
        playMaker.completePlayPeriodAlerts();
    },

    recordGameStats: function (team, thisPlaysResult) {
        let playStatsRecord = new MODULES.Constructors.GamePlayStatRecord(team.teamId, team.teamName, 1, 0, 0,  self.timeOfPossession(), 0, 0, 0); //construct new GamePlayStatRecord

        let playYards = thisPlaysResult.yards;
        if (thisPlaysResult.isPenalty) {
            //penaltySideOfBall on the attached entry is the COMMITTING unit; default to
            //OFFENSE for legacy/dead-ball results that carry no entry
            let penaltySide = thisPlaysResult.penalty && thisPlaysResult.penalty.penaltySideOfBall
                ? thisPlaysResult.penalty.penaltySideOfBall
                : MODULES.PENALTY_SIDE_OF_BALL_TYPES.OFFENSE;
            let penaltyYardsAbs = thisPlaysResult.penalty
                ? Math.abs(thisPlaysResult.penalty.yards)
                : Math.abs(thisPlaysResult.yards);

            let penaltyCount = thisPlaysResult.penaltyCount || 1; //a repeated delay of game carries two flags
            //defensive enforcement is added to the valid gain; offensive enforcement wipes the play
            playYards = penaltySide === MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE
                ? thisPlaysResult.yards - penaltyYardsAbs
                : 0;
            if (penaltySide === MODULES.PENALTY_SIDE_OF_BALL_TYPES.DEFENSE) {
                //a defensive foul is drawn by the offense but committed by the defense -
                //the count and yards belong to the defending team, not the team with the ball
                let defenseTeamId = team.teamId === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
                let defenseInfo = HELPERS.getTeamInfo(defenseTeamId);
                let defenseRecord = new MODULES.Constructors.GamePlayStatRecord(defenseTeamId, defenseInfo.teamName(), 0, 0, 0, 0, 0, 0, penaltyCount, -penaltyYardsAbs, 0, 0, 0, 0, 'DEFENSE');
                self.UpdateGameStat(defenseRecord);
            }
            else {
                playStatsRecord.totalPenalties = penaltyCount;
                playStatsRecord.totalPenaltyYards = -penaltyYardsAbs;
                playStatsRecord.totalPenaltySide = 'OFFENSE';
            }
        }

        if (thisPlaysResult.playType === GAME_PLAY_TYPES.RUN)
            playStatsRecord.totalYardsRushing = playYards;

        if (thisPlaysResult.playType === GAME_PLAY_TYPES.PASS)
            playStatsRecord.totalYardsPassing = playYards;

        if (thisPlaysResult.isTurnover)
            playStatsRecord.totalTurnovers = 1;

        if (thisPlaysResult.isTurnover && thisPlaysResult.isFumbleLost)
            playStatsRecord.totalFumblesLost = 1;

        if (thisPlaysResult.isTurnover && thisPlaysResult.isInterception)
            playStatsRecord.totalInterceptionsThrown = 1;

        if (!thisPlaysResult.isPenalty && (thisPlaysResult.isSack || thisPlaysResult.isTackle)) {
            let defenseTeamId = team.teamId === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
            let defenseInfo = HELPERS.getTeamInfo(defenseTeamId);
            let defenseRecord = new MODULES.Constructors.GamePlayStatRecord(defenseTeamId, defenseInfo.teamName(), 0, 0, 0, 0, 0, 0);
            defenseRecord.totalSacks = thisPlaysResult.isSack ? 1 : 0;
            defenseRecord.totalTackles = thisPlaysResult.isTackle ? 1 : 0;
            self.UpdateGameStat(defenseRecord);
        }

        if (thisPlaysResult.isFirstDown)
            playStatsRecord.totalFirstDowns = 1;

        if (thisPlaysResult.isThirdDownConversion)
            playStatsRecord.totalThirdDownConversions = 1;

        if (thisPlaysResult.isFourthDownConversion)
            playStatsRecord.totalFourthDownConversions = 1;

        let isFieldGoal = (thisPlaysResult.playType || '').toLowerCase() === 'fieldgoal';
        let isReturn = (thisPlaysResult.playResultText || '').toLowerCase().includes('return');
        if (thisPlaysResult.isFieldGoalAttempt || (isFieldGoal && !isReturn))
            playStatsRecord.totalFieldGoalAttempts = 1;

        if (thisPlaysResult.isFieldGoalMade || (isFieldGoal && !isReturn && (thisPlaysResult.playResultText || '').includes('GOOD') && !(thisPlaysResult.playResultText || '').includes('NO GOOD')))
            playStatsRecord.totalFieldGoalsMade = 1;

        let isExtraPoint = (thisPlaysResult.playType || '').toLowerCase() === 'extrapoint';
        if (thisPlaysResult.isExtraPointAttempt || (isExtraPoint && !isReturn))
            playStatsRecord.totalExtraPointAttempts = 1;

        if (thisPlaysResult.isExtraPointMade || (isExtraPoint && !isReturn && (thisPlaysResult.playResultText || '').includes('GOOD') && !(thisPlaysResult.playResultText || '').includes('NO GOOD')))
            playStatsRecord.totalExtraPointsMade = 1;

        self.UpdateGameStat(playStatsRecord);
    },

    play: function (playSelected, pointAttemptPlayType) {
        playSelected = playSelected || $('input[name=selectPlay]:checked').val();
        if (playSelected) {
            self.hasRolled(false); //reset flag so player has to roll before making next play

            //clear results in list of die values
            $("#diceValues").empty();

            let thisPlaysResult = playMaker.getPlayResult(playSelected, pointAttemptPlayType);

            //show potential play result alerts
            console.log('Play result:', thisPlaysResult);
            playMaker.ShowPlayResultAlerts(thisPlaysResult);

            //turnover plays are already recorded (with the correct pre-turnover team/down) inside getPlayResult
            if (!thisPlaysResult.isTurnover && !thisPlaysResult.wasRecorded) {
                playMaker.recordPlay(thisPlaysResult);
            }

            MODULES.GameVariables.TotalPlayCount += 1;
        } else {
            self.hasRolled(true);
            self.ShowGameAlert('Choose a play', {
                title: 'No Play Selected',
                tone: 'info'
            });
        }
    },

    playAfterTouchdown: function () {
        let playSelected = $('input[name=afterTDPlay]:checked').val();
        let spot = MODULES.Constants.EXTRA_POINT_KICK_SPOT;

        self.yardsTraveled(0); //reset yards traveled since team already got TD
        self.pointAttemptAfterTouchDown(false); //reset point after attempt flag
        self.StopCounter();
        self.StopPlayClock();

        if (playSelected === GAME_PLAY_TYPES.EXTRAPOINT) {
            self.currentTeamWithBall(self.pointAttemptTeamId);
            self.isTwoPointConversion(false);
            self.isExtraPointKick(true);
            self.SetupKickoff();
        }
        else if (playSelected === GAME_PLAY_TYPES.TWOPOINTCONVERSION) {
            spot = MODULES.Constants.TWO_POINT_CONVERSION_SPOT;
            self.currentTeamWithBall(self.pointAttemptTeamId);
            self.isTwoPointConversion(true);
            self.showKickoffControls(false);
            self.hasRolled(false);
            self.currentDown(1);
            self.yardsToFirst(spot);
        }

        self.ballSpotStart(100 - spot);
        self.SetBallPosition();
        //this is going to use same kickoff params as normal kickoffs
        //already wrote conversion from kickoff power and angle [e.g. convertKickoffPowerToYards('extrapoint', 39, 40);]
    },

    addScore: function (type) {
        let score = 0;
        switch (type) {
            case SCORE_TYPES.TOUCHDOWN:
                score = 6;
                break;
            case SCORE_TYPES.FIELDGOAL:
                score = 3;
                break;
            case SCORE_TYPES.EXTRAPOINT:
                score = 1;
                break;
            case SCORE_TYPES.SAFETY:
            case SCORE_TYPES.TWOPOINTCONVERSION:
                score = 2;
                break;
        }

            let scoringTeamId = self.currentTeamWithBall();
            if (type === SCORE_TYPES.SAFETY)
                scoringTeamId = scoringTeamId === self.homeTeamID() ? self.awayTeamID() : self.homeTeamID();
            let scoringTeam = HELPERS.getTeamInfo(scoringTeamId);

        if (currentTeamWithBall() === homeTeamID()) {
            //add score to home team, unless safety
            if (type === SCORE_TYPES.SAFETY)
                awayTeamScore(awayTeamScore() + score);
            else
                homeTeamScore(homeTeamScore() + score);
        }
        else { //add score to away team, unless safety
            if (type === SCORE_TYPES.SAFETY)
                homeTeamScore(homeTeamScore() + score);
            else
                awayTeamScore(awayTeamScore() + score);
        }

        //update the box score
        self.UpdateBoxScore();

        //OVERTIME: Flag if defense scores (safety or return TD) in OT - game ends immediately
        if (self.isOvertimeGame && self.isOvertimeGame() && (type === SCORE_TYPES.SAFETY || (type === SCORE_TYPES.TOUCHDOWN && self.pointAttemptTeamId !== 0))) {
            //This covers: safety by defense, and return touchdowns (pick-6 or fumble return TD)
            //A return TD is marked with pointAttemptTeamId set to the defensive team
            if (self.currentTeamWithBall() !== scoringTeamId) {
                //Defense scored (not the offensive team)
                if (self.defensiveScoredInOT && typeof self.defensiveScoredInOT === 'function') {
                    self.defensiveScoredInOT(true);
                }
                self.gameOver(true);
                sim.addCompletedGameToHistory();
                self.StopCounter();
                self.StopPlayClock();
                self.ShowGameAlert('Final Score: ' + self.homeTeamInfo().teamName() + ' ' + self.homeTeamScore() +
                    ' - ' + self.awayTeamInfo().teamName() + ' ' + self.awayTeamScore(), {
                    title: 'Game Over - Overtime',
                    tone: 'final'
                });
            }
        }

        if (scoringTeam) {
            setTimeout(function () {
                playMaker.displayPlayToast(score, type, null, scoringTeam);
            }, 0);
        }

        self.StopCounter(); //the clock stops after any score, until the next kickoff/snap
    },
    ShowPlayResultAlerts: function (playResult) {
        let offensiveTeam = HELPERS.getTeamInfo(self.currentTeamWithBall());

        //show alert for 4th down
        if (self.currentDown() === 4) {
            self.ShowGameAlert('4th Down - ' + offensiveTeam.teamName() + ' - ' + HELPERS.getDownText(self.currentDown(), self.yardsToFirst()), {
                title: '4th Down',
                tone: 'warning'
            });
        }

        //show alert for turnovers - by this time, the possession has already changed
        //a return that ended in a touchdown never shows the "take over" alert - the scoring
        //toast announced the points instead, and the recovering team has no ball to take over yet
        if (playResult.isTurnover && !playResult.isReturnTouchdown) {
            self.ShowGameAlert(playResult.getTurnoverType() + ' - ' + offensiveTeam.teamName() + ' take over at the ' + HELPERS.getYardText() + ' yard line', {
                title: 'Turnover',
                tone: 'forfeit'
            });
        }

        if (playResult.isPenalty) {
            self.ShowGameAlert(playResult.playResultText, {
                title: 'Penalty',
                tone: 'penalty'
            });
        }
    }
};
