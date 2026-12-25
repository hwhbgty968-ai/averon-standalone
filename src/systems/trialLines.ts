// Everything anybody says in court. Words only: who gets which, and what it does to the jury, is worked out in trial.ts.
import type { Proof } from './justice';

/** What they say, what you ask, what comes back, and what an investigator would have told you. */
export type Weak = [says: string, ask: string, back: string, note: string];
/** The same ground, but solid. Asking only makes it worse for you. */
export type Sound = [says: string, ask: string, back: string];
/** 'fight' lines are for when the other one started it, 'mine' for when you did and somebody saw. */
export interface Angle { id: string; when?: 'night' | 'day' | 'gun' | 'fight' | 'mine'; only?: 'weak' | 'sound'; weak: Weak[]; sound: Sound[] }
export type Kind = 'eye' | 'officer' | 'lab' | 'cctv' | 'prints' | 'phone' | 'detective';
export const KIND_OF: Record<Proof, Kind> = { witness: 'eye', officer: 'officer', ballistics: 'lab', cctv: 'cctv', prints: 'prints', phone: 'phone' };
export const KIND_WORD: Record<Kind, string> = { eye: 'eyewitness', officer: 'police officer', lab: 'firearms expert', cctv: 'video expert', prints: 'fingerprint expert', phone: 'phone expert', detective: 'the detective on the case' };

/** Slots: {place} {hour} {months} {deed} {sky} {wrongsky} */
export const ANGLES: Record<Kind, Angle[]> = {
  eye: [
    { id: 'began', when: 'fight', only: 'weak', weak: [
      [`The defendant hit them. I saw it. Hard.`, `Who hit first?`, `"Oh, the other one." There is a silence. "Nobody asked me that," says the witness. "I did think it was odd that nobody asked me that."`, `The witness told the first officer that the other one swung first. It is in his notebook. It did not make it into the statement.`],
      [`I heard shouting, I turned round, and the defendant was hitting somebody.`, `So what happened before you turned round?`, `"I do not know. I had my back to it." "You did not see who started it?" "I saw who was winning," says the witness.`, `They only turned round when they heard shouting. They missed the first half of it, and the first half is the part that matters.`],
      [`I have seen fights before. The defendant knew what they were doing.`, `And what was the other person doing when it began?`, `"Swinging," says the witness. "At the defendant?" "Well, yes. That is how it began."`, `Push them on how it began. They go quiet every time.`],
      [`It went on for a good half a minute. The defendant could have walked away.`, `Did my client try to walk away?`, `"Backwards, yes. A few steps. The other one came after them." The witness looks as if they have only just thought about it.`, `They told their sister that you were walking backwards. Ask them which way you were walking.`],
    ], sound: [[`I only saw the end of it.`, `Who started it?`, `"I only saw the end of it."`]] },
    { id: 'mine', when: 'mine', only: 'sound', weak: [[`I saw how it started.`, `Are you sure about how it started?`, `"No."`, `They are not sure how it started.`]], sound: [
      [`I was watching from before it began. The other person was not doing anything.`, `Who hit first?`, `"The defendant did." The witness does not even have to think about it. "I have just said so."`],
      [`They were standing there, minding their own business, and then they were on the floor.`, `Are you certain that my client was not defending themselves?`, `"From what? They were holding a sandwich."`],
    ] },
    { id: 'light', when: 'night', weak: [
      [`It was {hour}. The street lamp by me has been out since June, but I saw a figure, clear as anything.`, `You say you saw a face. By what light?`, `"There was the light from my phone." "And where was your phone pointing?" The witness thinks about it. "At me."`, `The council confirms it: the lamp on that corner had been broken for weeks.`],
      [`It was {hour} and the shop signs had gone off. My eyes had got used to it.`, `How much could you really see at that hour?`, `"You could see that there was somebody." "Somebody." "Yes." "Could you see that it was my client?" "I could see that it was somebody."`, `I stood on that spot at the same time of night. I walked into a bollard.`],
    ], sound: [[`It was {hour}, right under a street lamp. You could have read a newspaper by it.`, `How much light was there, exactly?`, `"There is a floodlight on that corner. I have complained about it to the council four times. They will have the letters."`]] },
    { id: 'sun', when: 'day', weak: [
      [`The sun was right in my eyes, but I saw the whole thing.`, `If the sun was in your eyes, what did you see?`, `"A shape. A sort of dark shape, running." "Running towards you?" "Running towards the sun."`, `Low sun, straight down the street, at that time of day. I took a photograph. It is just white.`],
    ], sound: [[`It was broad daylight. There was nothing between us at all.`, `Was anything blocking your view?`, `"There was nothing there. It was {hour} and there was nothing there. That is why I was the only one who saw."`]] },
    { id: 'far', weak: [
      [`I was on the other side of {place}, up by the lights. I have very good instincts about people.`, `How far away were you standing?`, `"About from here to..." A long look round the courtroom. "It would have to be a bigger room."`, `I paced it out. Ninety metres, with a bus stop in the way.`],
      [`I saw it from my window. I am on the fourth floor, on the far side of the road.`, `What can you see of a person from the fourth floor?`, `"Mostly hair." "And what colour was the hair?" "They had a hat on."`, `I went up there. You can see the tops of people's heads and a lot of pigeons.`],
    ], sound: [[`They went right past me. Close enough to tread on my foot, which they did.`, `How far away were you standing?`, `"I have just told you. They stood on my foot. I went to the doctor with it."`], [`I was two steps away. I could have put my hand out.`, `Could you be mistaken about the distance?`, `"I had to step back to let them past. So, no."`]] },
    { id: 'brief', weak: [
      [`It was all over in a second or two. But you do not forget a face.`, `Would you close your eyes, and tell us when that much time has passed?`, `The eyes close. "...Now." The clerk looks at a watch. It was a second and a half, and the whole room felt how short that is.`, `Two seconds at the very most, from the timings on the emergency call.`],
      [`I looked up, and it was done, and they were already running.`, `Did you see the face before they turned to run, or after?`, `"After." "So you saw..." "The back. I saw the back of the face."`, `The first statement says "I looked up when I heard them running".`],
    ], sound: [[`I stood there and watched all of it. I could not move. It was about two minutes and it felt like an hour.`, `How long did you actually see the face for?`, `"Long enough to think: I am going to have to do this one day. In a room like this one."`]] },
    { id: 'glasses', weak: [
      [`I recognised the way of standing. I had just come out of the swimming baths.`, `Do you usually wear glasses?`, `"Only for distance." Nobody says anything for a while. "Oh," says the witness.`, `Prescription of minus four and a half. The glasses were in a locker at the baths.`],
      [`I only wear glasses for driving. And reading. And screens.`, `What does the clock at the back of this room say?`, `A very long squint. "Ten past... is that a clock?" It is a picture of a former judge.`, `An optician two streets away remembers the witness. They are eleven months overdue.`],
    ], sound: [[`There is nothing wrong with my eyes. I fly kites in competitions.`, `What does the clock at the back of this room say?`, `"It says you have been talking for nineteen minutes." Several jurors check. It does.`]] },
    { id: 'drink', weak: [
      [`I had been out with people from work. It was somebody's leaving do. I was absolutely fine.`, `How much had you had to drink?`, `"Two." "Two what?" There is a pause you could park a car in. "Bottles."`, `The bar remembers them. The bar has a photograph up.`],
      [`I had stopped on the way home for some food and a sit down.`, `Where were you sitting?`, `"On the kerb." "Why the kerb?" "It was the first thing I came to."`, `The paramedics offered the witness a lift home, twice, for reasons that had nothing to do with the crime.`],
    ], sound: [[`I do not drink. I was on my way to a night shift.`, `How much had you had to drink?`, `"Nothing since my wedding. That was not a good wedding."`]] },
    { id: 'gun', when: 'gun', weak: [
      [`All I could see was the gun. It was the size of a door.`, `Describe the gun for us. Now describe the face.`, `The gun takes a minute and a half, with hand movements. The face is "normal".`, `Everything in the statement is about the weapon. There is one line about the person. It says "yes".`],
      [`There was a gun. I looked at the gun, and then at the gun, and then I ran.`, `And at what point did you look at the face?`, `"I meant to." "But did you?" "There was a gun," says the witness, reasonably.`, `People look at the weapon. There are forty years of studies on it.`],
    ], sound: [[`I did not see a weapon at first. I was looking straight at the face.`, `Were you looking at the gun, or at the face?`, `"The face. My mother taught me always to look at the face. She dealt cards for a living."`]] },
    { id: 'lineup', weak: [
      [`The police showed me some pictures. The officer was very helpful.`, `What did the officer say to you while you were looking at them?`, `"He said, 'Are you sure you do not mean number four?'" The jury looks at the prosecutor. The prosecutor looks at some papers.`, `The officer running the line-up knew which one was you. They are not supposed to.`],
      [`I went to the station and picked the defendant out of a line-up.`, `Did anybody else in that line-up look anything like my client?`, `"One was a lady of about seventy. One was the man from the canteen. He still had the apron on."`, `I have seen the line-up photograph. You are the only person in it who is not smiling at a friend.`],
    ], sound: [[`They put twelve photographs down and told me the person might not be there at all. I picked one straight away.`, `What did the officer say to you when you chose?`, `"Nothing. I asked if I had got it right and she said she was not allowed to know."`]] },
    { id: 'story', weak: [
      [`The coat was red. Dark red. I am certain of that.`, `Would you read us what you told the police on the night?`, `A sheet of paper is passed up. "'The coat was blue.'" A pause. "It was a reddish blue."`, `Statement on the night: coat blue. Statement now: coat red.`],
      [`There was one person, alone. I have always said so.`, `Is that what it says in your first statement?`, `"'There were two of them,'" the witness reads out, in a much smaller voice than before.`, `First statement: two people. By the third statement there is only one, and it is you.`],
    ], sound: [[`It is what I said on the night, and it is what I will say tomorrow.`, `Is that what it says in your first statement?`, `It is read out. It is the same, almost word for word. Somebody in the jury nods.`]] },
    { id: 'grudge', weak: [
      [`I know the defendant, yes. Everybody round here does.`, `Have the two of you ever had a disagreement?`, `"That was about a parking space." "How long ago?" "Eleven years," says the witness. "And four months."`, `There is history. A parking space, a skip, and nine letters to the council.`],
      [`I have nothing against the defendant personally.`, `Whose shop closed when my client's business opened?`, `"My brother's," says the witness, and then, because nobody has said anything, "he sells candles now. Online."`, `Family business. It went under last year, and they blame you by name.`],
    ], sound: [[`I had never seen the defendant before in my life.`, `You do not like my client, do you?`, `"I do not know your client. I would quite like to keep it that way."`]] },
    { id: 'reward', weak: [
      [`I just wanted to do the right thing.`, `Was there a reward for doing the right thing?`, `"Five thousand dollars." "Have you still got it?" "I have got a boat," says the witness.`, `The crime line paid out in the same week as the statement. Not before it. The same week.`],
      [`Nobody asked me to come forward. I did it on my own.`, `How much is the newspaper paying you?`, `"That is separate." "How much?" "It depends on how today goes." The judge writes something down, very hard.`, `Signed with a newspaper. There is a bonus for a conviction. It is in writing.`],
    ], sound: [[`They told me there was a reward. I said to give it to the family.`, `What are you getting for being here today?`, `"A sandwich. It was cheese." Two of the jury smile. Not at you.`]] },
    { id: 'news', weak: [
      [`I knew the face the second I saw it on the television.`, `So you had seen my client's picture before you picked them out?`, `"It was on every channel. It had the name under it." "And what was the word above it?" "...'Suspect'."`, `Your picture was on the news two days before the line-up.`],
      [`We have talked about it a lot, all of us who were there.`, `Who else have you discussed your evidence with?`, `"Only the others who saw it. There is a group chat." "And do you all agree?" "We do now."`, `There is a group chat. It is called "Justice", and it has a little drawing of a hammer.`],
    ], sound: [[`I stayed away from the news, like they told me to.`, `You have read all about this case, have you not?`, `"I do not own a television. People always look at me like that when I say it."`]] },
    { id: 'memory', weak: [
      [`It has been {months}, but I remember it like yesterday.`, `What did you have for dinner that evening?`, `"I... well, that was {months} ago." "It was the same evening." Nobody says anything for a second, and it lands.`, `Could not tell me what day of the week it was. Then told me two different ones.`],
      [`I remember everything about it. Everything.`, `What was the weather doing?`, `"It was {wrongsky}." The weather record goes up on the screen. It was {sky}.`, `The weather in the statement is the wrong weather. I checked it with the airport.`],
    ], sound: [[`I wrote it all down when I got home. I write everything down.`, `After {months}, how can you possibly remember?`, `A small notebook comes out of a pocket. The page has the date on it, and the time, and a rather good drawing.`]] },
    { id: 'clothes', weak: [
      [`It was the jacket I recognised. Dark, with a zip.`, `How many people in this room have a dark jacket with a zip?`, `The witness starts to count, gets to nine, and has to include one of the jury.`, `It is the third best selling jacket in the city. I bought one to show you. It is quite nice.`],
      [`I knew them by their shoes. White ones.`, `What colour are my client's shoes?`, `Everybody leans over to look, including the judge. They are not what the witness said they were.`, `White shoes, says the statement. Nobody took your shoes, because yours are not.`],
    ], sound: [[`I could not tell you what they were wearing. I was looking at the face.`, `What was the person wearing?`, `"I have said. I do not know. I know the face." It sounds a lot more honest than it helps you.`]] },
    { id: 'busy', weak: [
      [`I was getting the twins into the car at the time.`, `And what were the twins doing while you watched?`, `"One was biting the other one." "So you were looking at..." "The one doing the biting. You have to."`, `Two children, one car seat, one missing shoe. I would not have noticed a parade.`],
      [`I was on the phone, but I can do two things at once.`, `Who were you talking to?`, `"The gas company." "How long had you been waiting?" "Fifty minutes. Somebody had just picked up." Even the clerk winces.`, `Phone records: on a call to the gas company for the whole of it. They got through at the exact moment.`],
    ], sound: [[`I was waiting for a bus. There was nothing else to look at.`, `What else was going on at the time?`, `"Nothing. It is a very quiet bus stop. The bus has not come since, either."`]] },
    { id: 'reflect', weak: [
      [`I saw it in the shop window. The reflection was perfect.`, `So you never looked at them directly?`, `"I saw them in the glass." "Then which hand was the watch on?" "The left. No. The... it would be the other one."`, `It is a double-glazed window with a mannequin behind it. I think the witness may have seen the mannequin.`],
    ], sound: [[`I turned right round to look. I wish I had not.`, `Did you have your back to it?`, `"To begin with. Then I turned round. That is the part I still see."`]] },
  ],
  officer: [
    { id: 'notes', weak: [
      [`My notes were made at the time, and they match my colleague's.`, `Were you and your colleague together when you wrote them?`, `"In the same room." "At the same table?" "It is a small station." "With the same pen?" There is no answer to that.`, `Both notebooks have the same spelling mistake, in the same word, on the same line.`],
      [`I wrote it up as soon as I could.`, `Which day was "as soon as I could"?`, `"The Thursday." It happened on a Sunday. One of the jury counts it out on their fingers.`, `The notes are dated four days later.`],
    ], sound: [[`I wrote my notes in the car, within ten minutes. They are timed.`, `When did you write these notes?`, `"Eleven minutes afterwards. My handwriting is usually better than that. My hands were cold."`]] },
    { id: 'camera', weak: [
      [`My body camera was not recording at that moment, unfortunately.`, `Why was your camera off?`, `"The battery had gone." "It filmed you buying a coffee eight minutes later." The officer considers this. "It got better."`, `The camera was working before it and after it. There is a very good shot of a coffee.`],
    ], sound: [[`The whole thing is on my body camera.`, `So we only have your word for this?`, `The screen comes down. It is four minutes long. Nobody in the room coughs.`]] },
    { id: 'sight', weak: [
      [`I went after them on foot and never lost them, apart from the corner.`, `How long were they out of your sight at the corner?`, `"Half a minute." "And how many people were there when you got round it?" "It was market day," says the officer, sadly.`, `Thirty-four seconds, on the other officer's radio. In a crowd.`],
      [`We followed the vehicle through {place} the whole way.`, `The whole way? What about the tunnel?`, `"There was a short time in the tunnel." "And how many cars came out of it?" "All of them," says the officer.`, `They lost you, and then they found a car. That is not the same as not losing you.`],
    ], sound: [[`I never took my eyes off them.`, `How long were they out of your sight?`, `"They were not. I ran into a bin. I did not look at the bin."`]] },
    { id: 'back', weak: [
      [`I saw the suspect from behind, and I recognised the build.`, `What is so memorable about my client's back?`, `You turn round to show it. The jury looks at your back. It is a back. Somebody at the end of the row nearly laughs.`, `The report says "average build". It says it three times.`],
    ], sound: [[`I was face to face with them. We both stopped. Then they ran.`, `You only saw them from behind, did you not?`, `"No. I saw them from the front, and then from behind. In that order."`]] },
    { id: 'rights', weak: [
      [`The defendant said something to me in the car.`, `Had my client been read their rights by then?`, `"I was about to." The judge takes off a pair of glasses. "The jury will forget about the car," says the judge.`, `No rights read until the station. Whatever you said in that car does not count.`],
    ], sound: [[`I read them their rights, and then they said something anyway.`, `Had my client been read their rights by then?`, `"Twice. Once in the street, and once in the car, because they would not stop talking."`]] },
    { id: 'record', weak: [
      [`I used no more force than I had to.`, `How many complaints have been made about you this year?`, `"Upheld ones?" "Let us start with those." "Two," says the officer, to the microphone and nobody else.`, `Two complaints upheld this year. One was about making an arrest fit.`],
    ], sound: [[`I have been doing this for nineteen years.`, `How many complaints have been made about you?`, `"In nineteen years? One. It was about my singing."`]] },
    { id: 'dark', when: 'night', weak: [
      [`It was dark and we were moving fast, but you get a feeling.`, `Is "a feeling" in the police manual?`, `"Not under that name." "Under any name?" The officer takes a drink of water, for quite a long time.`, `The word in the report is "believed". Not "saw". "Believed".`],
    ], sound: [[`I had a torch on them the whole time.`, `Was it not very dark?`, `"It was. That is why I had the torch." You do not get anywhere with the torch.`]] },
  ],
  lab: [
    { id: 'match', weak: [
      [`The marks on the casing are consistent with that weapon.`, `Does "consistent with" mean that it was that gun?`, `"It means it could not be ruled out." "How many guns in AVERON could you not rule out?" "Oh, thousands," says the expert, happily.`, `"Consistent with" is a phrase. It means "maybe".`],
    ], sound: [[`I had both casings under the microscope for two days. It is that gun.`, `Does that mean you are certain?`, `"I have been asked that four hundred times and said yes nine. This is one of the nine."`]] },
    { id: 'chain', weak: [
      [`The casing was booked in at the lab on the Friday.`, `Where was it between the Tuesday and the Friday?`, `"In a drawer." "A locked drawer?" "A drawer," says the expert.`, `Three days with nobody's signature on it.`],
      [`It came to us in an envelope.`, `Was the envelope sealed?`, `"It had been. At some point." The envelope is held up. It has a shopping list on the back.`, `The seal number on the form is not the seal number on the bag.`],
    ], sound: [[`Every person who touched it signed for it. There are three names, and I am one.`, `Where was it before it reached you?`, `The sheet goes round the jury. Three signatures, three times, no gaps. It is a very tidy piece of paper.`]] },
    { id: 'hand', weak: [
      [`The weapon has been linked to the defendant.`, `Can you tell us who was holding it?`, `"No." "Can the gun?" "No," says the expert. "I have often wished it could."`, `It can say which gun. It cannot say whose hand.`],
    ], sound: [[`There was residue on the defendant's right sleeve.`, `Can you tell us who was holding it?`, `"I can tell you whose sleeve was next to it." The jury looks at your sleeve. You find that you have moved it.`]] },
    { id: 'error', weak: [
      [`Our laboratory is very well regarded.`, `How did it do at its last inspection?`, `"We have dealt with most of the points." "How many points were there?" "Forty-one."`, `The inspectors' report has a chapter called "The Fridge".`],
    ], sound: [[`A second laboratory did it all again, without being told our answer. They got the same one.`, `Has your laboratory ever made a mistake?`, `"Yes. That is why there were two." You wish you had not asked.`]] },
    { id: 'count', weak: [
      [`We recovered most of the casings.`, `How many did you not recover?`, `"We think four." "So there may have been another gun?" "There may have been a brass band," says the expert. "We only had what we had."`, `Shots heard: nine. Casings found: five. Nobody has explained the other four.`],
    ], sound: [[`Every shot that was heard is on my table.`, `Is anything missing?`, `"No. I counted them, and then I made somebody else count them."`]] },
  ],
  cctv: [
    { id: 'clock', weak: [
      [`The recording is timed at {hour}.`, `Who set the clock on that camera?`, `"The shop did." "When?" "When it opened. It has not been changed for the summer. Or the winter." "Which winter?" "Any of them."`, `That clock is an hour and seven minutes out.`],
    ], sound: [[`We checked the camera's clock against three others. It is right to the second.`, `How do we know the time on it is right?`, `"There is a church in the picture," says the expert. "It has a clock."`]] },
    { id: 'blur', weak: [
      [`We have enhanced the image, and it shows a person.`, `How many dots make up the face?`, `"In the original? Eleven." The picture goes up. It could be anybody. It could be a loaf.`, `They have made it bigger. That is not the same as making it clearer.`],
      [`You can see the defendant quite clearly if you know what you are looking for.`, `And if you do not know what you are looking for?`, `The jury looks at the screen for a while. One of them turns their head sideways. "Is that a bush?" somebody says.`, `Two people at the lab looked at it. One saw you. One saw a man called Trevor.`],
    ], sound: [[`It is a new camera. You can count the buttons.`, `Is that picture really clear enough?`, `It goes up on the wall, four metres high. You can count the buttons. You recognise the shirt.`]] },
    { id: 'height', weak: [
      [`From the picture we worked out how tall the person was.`, `How exact is that?`, `"To within about fifteen centimetres." "Either way?" "Either way." Half the jury are now suspects.`, `The lens bends everything near the edge. A lamp post in the same shot is nine metres tall and also leaning.`],
    ], sound: [[`We went back and stood somebody in the same spot, against a ruler.`, `How exact is the height?`, `"To the width of my thumb," says the expert, and shows the court a thumb.`]] },
    { id: 'gap', weak: [
      [`We have the footage from just before, and just after.`, `What about during?`, `"There is a gap." "How long a gap?" "The length of the thing you are asking about."`, `Ninety seconds missing. The log says "lorry".`],
    ], sound: [[`It is one recording, start to finish, with no cuts.`, `Is any of it missing?`, `"No. I can play you all of it. It is six hours. There is a fox at four o'clock."`]] },
    { id: 'gait', weak: [
      [`We compared the way the person walks with the way the defendant walks.`, `Where did you train in walking?`, `"There was a weekend course." "Did you pass?" "Everybody passed," says the expert. "It was a very friendly course."`, `Walking analysis. Two days, in a hotel by an airport, with lunch.`],
    ], sound: [[`I have not said anything about the walk. I have only said what is in the picture.`, `Are you going to tell us you can recognise a walk?`, `"No. I think that is nonsense." The jury likes this expert a great deal.`]] },
  ],
  prints: [
    { id: 'partial', weak: [
      [`We found a partial print that matches the defendant.`, `How much of a finger is a partial print?`, `"In this case, about a third." "Which third?" "The side." You hold up the side of a finger, and look at it, and so does everybody.`, `Seven points of similarity. Most countries want twelve. Some want sixteen.`],
    ], sound: [[`It is a full set. All five fingers, and the palm.`, `How much of a print did you find?`, `"The whole hand." It goes up on the screen. It looks like somebody waving.`]] },
    { id: 'date', weak: [
      [`The defendant's fingerprints were found at the scene.`, `When were they left there?`, `"Nobody can tell you that." "Could it have been last year?" "It could have been any time since the handle was cleaned." "And when was it cleaned?" "It has not been."`, `Prints do not come with a date. Nobody has asked them about the date.`],
    ], sound: [[`The print was on top of fresh paint. The paint was one day old.`, `Can you say when it was left?`, `"Between Tuesday teatime and Wednesday teatime. It still had paint in it."`]] },
    { id: 'bag', weak: [
      [`The evidence was collected and put in a bag.`, `Who sealed the bag?`, `The bag is brought in. Everyone looks at it. It is open. It has been open for {months}. There is a biscuit in it.`, `The technician did not seal it. The technician is a nice person and knows it.`],
    ], sound: [[`I took it there, I sealed it there, and I opened it on the bench with a camera running.`, `Who sealed the bag?`, `"I did. It is on film. I am humming on it. I apologise for the humming."`]] },
    { id: 'others', weak: [
      [`There were a number of prints on the surface, including the defendant's.`, `How many other people's prints were there?`, `"Twenty-three." "And how many of those twenty-three have you spoken to?" There is some turning of pages. There is a lot of turning of pages.`, `Twenty-three other people touched it. They looked for one of them.`],
    ], sound: [[`It had been wiped clean. And then there was one set of prints on it.`, `How many other people's prints were there?`, `"None. Somebody had cleaned it. And then somebody had touched it." Everybody works out who.`]] },
  ],
  phone: [
    { id: 'mast', weak: [
      [`The defendant's phone was in the area of {place} at the time.`, `How big is "the area"?`, `"The mast covers about four square kilometres." "How many phones were in it?" "Sixty thousand," says the expert. "It was quiet."`, `It proves you were in the city. You live in the city.`],
    ], sound: [[`We have the phone's own location. It is good to about three metres.`, `How big is "the area"?`, `"About the size of this witness box." You look at the witness box. It is not a big box.`]] },
    { id: 'words', weak: [
      [`There was a call to a known criminal, an hour before.`, `What was said in that call?`, `"We do not know." "So it could have been about anything." "It lasted nine seconds," says the expert. "It could have been about anything short."`, `Nine seconds. That is a wrong number, or somebody asking if you want noodles.`],
    ], sound: [[`There were eleven calls that day, and a message that says "done".`, `What was said in those calls?`, `"I can only read you the message," says the expert, and does, again. It is still only one word long and it is still that word.`]] },
    { id: 'whose', weak: [
      [`The phone is registered to the defendant.`, `How do you know who was holding it?`, `"We do not." "Could somebody else have been using it?" "My daughter is usually using mine," says the expert, who will be hearing about that later.`, `Registered to you. So is the phone at your office, which nine people use.`],
    ], sound: [[`It was unlocked with a fingerprint, one minute before the call.`, `How do you know who was holding it?`, `"It was opened with a finger. We know whose finger."`]] },
    { id: 'delete', weak: [
      [`Some messages had been deleted, which we found suspicious.`, `When did you last delete a message?`, `"This morning." "Were you covering up a crime?" "It was about a sofa." Even the prosecutor is trying not to smile.`, `The deleted messages were recovered. They are about a dentist.`],
    ], sound: [[`Only one conversation had been deleted. Only that one, and only that night.`, `Lots of people delete messages, do they not?`, `"They do. They do not usually take the battery out afterwards and put it in a river."`]] },
  ],
  detective: [
    { id: 'tunnel', weak: [
      [`Our inquiries led us to the defendant.`, `How many other people did you look into?`, `"We had a strong suspect early on." "How many?" "It was a very strong suspect." "So, none." "It was very early on."`, `There are two other names in the file. Nobody ever rang them.`],
    ], sound: [[`We looked at nineteen people. We ruled out eighteen.`, `How many other people did you look into?`, `"Would you like the list?" The list is quite long, and there is a reason next to every name but one.`]] },
    { id: 'press', weak: [
      [`The interview was conducted fairly.`, `How long was my client in that room before you offered them water?`, `"There was a machine." "Did it work?" "...It took coins." "And who had my client's coins?" They were in a bag, on the detective's desk.`, `Five hours, no water, one biscuit. It is all on the tape.`],
    ], sound: [[`The interview is on tape. You are welcome to all of it.`, `Did you put pressure on my client?`, `A minute of it is played. The detective sounds kind, and tired, and entirely reasonable. It is terrible for you.`]] },
    { id: 'tip', weak: [
      [`We acted on information received.`, `Received from whom?`, `"I would rather not say." The judge would rather they did. "From somebody we were about to arrest," says the detective.`, `The tip came from someone with a very good reason to give them a different name.`],
    ], sound: [[`Nobody tipped us off. It was all just work.`, `Who gave you my client's name?`, `"Your client did. On the phone, to a pizza place, with the address."`]] },
    { id: 'notes', weak: [
      [`Everything relevant has been handed over.`, `And the things you decided were not relevant?`, `"There was a box." "Where is the box?" "There was a flood." "On the fourth floor?" The judge has stopped writing and is simply looking.`, `A box of papers was destroyed. It was the box with the other suspect in it.`],
    ], sound: [[`You have every page we have. I carried the boxes over myself.`, `What have you left out?`, `"Nothing. There are fourteen boxes. Page nine hundred is my lunch order. I left that in too."`]] },
  ],
};

/** The question you should never have asked. */
export const TRAPS: Record<'eye' | 'officer' | 'expert', [ask: string, back: string][]> = {
  eye: [
    [`You are lying, are you not?`, `The witness looks at you for a long moment. "I have not slept properly since it happened," they say. The jury is not looking at the witness any more. It is looking at you.`],
    [`Tell us again, in your own words, exactly what you saw.`, `They do. All of it. It is worse the second time, because now everybody knows what is coming.`],
    [`If it was not my client, then who was it?`, `"It was," says the witness, and points. Again. For longer.`],
    [`Why did you not try to stop it?`, `"I think about that every day," says the witness, very quietly. Somebody in the gallery starts to cry.`],
    [`You seem terribly sure of yourself.`, `"I am. I wish I was not." Nobody in the room has anything to add to that, and least of all you.`],
    [`How do we know that you did not do it?`, `There is a noise from the gallery. "Counsel," says the judge, "I should think very carefully about your next sentence. I should think about not having one."`],
    [`Is it not true that nobody likes you?`, `"My wife did," says the witness. Did. The whole room hears the word.`],
    [`Do you know who I am?`, `"Yes," says the witness. "That is why I nearly did not come." You hear twelve people breathe in.`],
  ],
  officer: [
    [`So you are a liar.`, `"No," says the officer, without raising their voice at all. The jury plainly believes it.`],
    [`Have you ever made a mistake?`, `"Yes. I let somebody go once, because they were very polite about it. I read about them the next morning."`],
    [`How do you sleep at night?`, `"I do not. Nights are when I work." Two jurors smile. It is the wrong two.`],
    [`You just wanted to go home, did you not?`, `"I have a daughter who is three. I always want to go home. I stayed until six."`],
    [`Can you prove any of this?`, `"There is a video," says the officer. You did not know that there was a video.`],
  ],
  expert: [
    [`Could you explain to the jury how all this works?`, `They could, and they do, for fifty minutes, with slides. By the end the jury could do it themselves, and has.`],
    [`Is this not all just guesswork?`, `"I have written the book on it," says the expert. It is not a figure of speech. They have brought the book.`],
    [`How sure are you, as a percentage?`, `"Ninety-nine point nine nine," says the expert. Twelve pens move at once.`],
    [`Are you not just saying what you are paid to say?`, `"I am paid the same either way. Last week I got a man off." The judge almost smiles.`],
  ],
};

export type Objection = 'hearsay' | 'guess' | 'leading' | 'unfair';
export const OBJECTIONS: Record<Objection, string> = { hearsay: 'Objection: that is hearsay', guess: 'Objection: the witness is guessing', leading: 'Objection: leading the witness', unfair: 'Objection: that is unfair to my client' };
/** Something in what was just said that should not have been. `ask` is the prosecutor's own fault. */
export const SLIPS: Record<Objection, { says: string; ask?: boolean }[]> = {
  hearsay: [
    { says: `And my neighbour told me it was definitely the defendant. She had it from her sister.` }, { says: `The man in the paper shop says he saw the whole thing as well.` },
    { says: `Somebody at work knows them, and apparently this is not the first time.` }, { says: `My cousin heard them planning it. He told me at a wedding.` }, { says: `They were all saying it afterwards. Everybody was saying it.` },
  ],
  guess: [
    { says: `You could tell they had been planning it for weeks.` }, { says: `I think they enjoyed it.` }, { says: `They must have had help. A person like that always has help.` },
    { says: `I expect they would have done it again if nobody had come.` }, { says: `They looked like somebody who was thinking about money.` },
  ],
  leading: [
    { says: `"And you saw the defendant's face perfectly clearly, did you not?" "Yes."`, ask: true }, { says: `"It would be fair to say you were terrified, would it not?" "It would."`, ask: true },
    { says: `"There is no doubt in your mind at all, is there?" "No."`, ask: true }, { says: `"And that is when the defendant ran away, laughing?" "Yes. Laughing. Yes."`, ask: true },
  ],
  unfair: [
    { says: `Well, everyone knows what the defendant is like.` }, { says: `You only have to look at the car they drive.` }, { says: `People with that much money think that they can do anything.` },
    { says: `They were in the papers last year as well, for something else.` }, { says: `It was exactly the sort of thing you would expect from that sort of person.` },
  ],
};

/** The witness gives way, or does not. Warm and honest people make you look like a bully. */
export const CRACKS = {
  nervous: [`Both hands are on the rail now. "I do not know. All right? I do not know. They told me I did, and I said yes."`, `The witness looks at the prosecutor for help, and does not get any. "It might not have been," they say.`, `"Could I have some water?" The glass knocks against the rail. "I only said I thought so. I only ever said I thought so."`],
  liar: [`"I may have added that bit," says the witness. "Which bit?" "The... from the beginning."`, `There is a very long silence, and at the end of it the witness is a slightly different person. "Can I change my statement?"`, `"I never said I was there. I said I know what happened." The judge puts down the pen. "Those," says the judge, "are different."`],
  angry: [`"Because they DESERVE it!" It rings round the room. The witness sits down again. "Is what I mean," they add.`, `"I do not have to listen to this!" They do, actually. The judge explains that they do. It takes a while.`, `The witness has gone a remarkable colour. "Fine. I did not see the face. Is that what you want? I KNOW it was them."`],
  plain: [`The question comes again, more quietly. The witness opens their mouth, and shuts it, and looks at the jury. "I suppose I could be wrong," they say.`, `"When you put it like that," says the witness, and does not finish. They do not have to.`, `The witness takes a breath. "No. In all honesty, I could not swear to it." Your lawyer sits down before anything can spoil it.`],
};
export const HOLDS = [
  `"I have answered that," says the witness, and turns to the judge, who agrees.`, `They look straight at your lawyer. "You can ask me nine more times. It will be the same." You believe them. So does the jury.`,
  `One question too many. The witness finds their feet, and says the whole thing again, better.`, `"You are trying to upset me," says the witness. "It is working. It is still true." The front row of the jury folds its arms.`,
  `The witness starts to cry. The judge calls ten minutes. You spend all ten of them being looked at.`, `"That is enough, counsel," says the judge. "We are not at the circus." It gets a laugh. It is not on your side.`,
];
export const MENDS = [
  `Then the prosecutor stands up again. "Just one thing. Was it the person sitting there?" "Yes," says the witness. Some of the good work comes undone.`,
  `The prosecutor gets up, does up a button, and asks two gentle questions. The witness answers both of them well.`,
  `"Take your time," says the prosecutor. "Has anything you heard today changed what you saw?" "No." It helps them. Not enough, but some.`,
];
export const POINTS = [
  `"Is that person in this room?" The witness lifts an arm, slowly, and points at you.`, `"Would you show the court?" It is very quiet. The finger does not shake at all. It is pointing at you.`,
  `"Do you see them here today?" "There," says the witness. You feel it before you look up.`,
];
export const WRONG = [`"Would you point to them for us?" The witness points, with great confidence, at one of the court officers.`, `"Is that person here?" The witness looks round, and round again, and points at juror number five.`, `"Do you see them in this room?" The witness points at your lawyer.`];

// ---------- The interview ----------
export type Topic = Proof | 'any';
/** What is asked, what the truth sounds like, and what a lie does. */
export const ASKED: [Topic, string, string, string][] = [
  ['witness', `Somebody watched you do it, from start to finish. They were eating a sandwich. Were you there?`, `I was there.`, `Then they need a better sandwich. I was not.`],
  ['witness', `I have a person downstairs who has just picked your photograph out of twelve. It took them four seconds. Why is that?`, `Because it was me they saw.`, `I have one of those faces.`],
  ['witness', `Our witness says you looked right at them. They have not been able to stop thinking about it. Do you remember them?`, `Yes. I remember them.`, `I have never seen them before.`],
  ['witness', `Three people heard your voice. One of them does impressions, and I have to say it was very good. What were you shouting?`, `I told them to get back.`, `I was not shouting anything. I was not there.`],
  ['witness', `The person who saw you has asked if they need to move house. What should I tell them?`, `Tell them that they are safe. It is over.`, `Tell them they have got the wrong person.`],
  ['witness', `Somebody described your walk to me. Then you walked in here. Do you want to talk about that?`, `No point. It was me.`, `Lots of people walk.`],
  ['ballistics', `The casings at the scene came out of a gun linked to you. How did they get there?`, `I fired it.`, `I sold that gun months ago.`],
  ['ballistics', `Where is the gun now?`, `I got rid of it.`, `What gun?`],
  ['ballistics', `The lab is very excited about a small scratch on a piece of brass. It is the same small scratch as on yours. Can you explain it?`, `It is the same gun.`, `The lab gets excited about a lot of things.`],
  ['ballistics', `Have you washed your hands since this happened? It is all right. It does not always come off.`, `You will find it. I fired a gun.`, `I was at a firework display.`],
  ['ballistics', `Did you mean to fire it?`, `Yes. In that moment, I did.`, `I have never fired a gun in my life.`],
  ['cctv', `This is from the camera on the corner. It is your height, your jacket and your haircut. Who is it?`, `It is me.`, `It is somebody with good taste in jackets.`],
  ['cctv', `There are eleven cameras between there and your car. You are on nine of them. What were you doing?`, `Leaving. Quickly.`, `Going for a walk. I like walks.`],
  ['cctv', `You look into the camera here. Right into it. What were you thinking?`, `That I had made a mistake.`, `That is not me.`],
  ['cctv', `In this one you are running. In this one you are not. What happened in between?`, `I saw a police car, and I tried to look normal.`, `Those are two different people.`],
  ['cctv', `Why did you change your jacket in the car park?`, `So that nobody would know me.`, `I was warm.`],
  ['officer', `My own officers chased you from the scene. Are you going to call them liars?`, `No. They have got it right.`, `I am going to call them mistaken.`],
  ['officer', `One of my constables sprained an ankle going after you. He would like to know why you ran.`, `Because I had done it.`, `Because people were chasing me.`],
  ['officer', `You said something to the arresting officer. She wrote it down. Do you want to tell me what it was, before I read it out?`, `I said I was sorry.`, `I did not say anything.`],
  ['officer', `They told you to stop four times. We counted, on the recording. Did you hear them?`, `I heard them the first time.`, `I had music on.`],
  ['phone', `You rang a very interesting number, an hour before. What did you talk about?`, `What was going to happen.`, `The weather.`],
  ['phone', `Your phone was switched off for exactly forty minutes. Guess which forty.`, `I turned it off so you could not follow it.`, `The battery is terrible.`],
  ['phone', `Who is "Uncle"? You have not got an uncle. We checked.`, `He is the one who arranged it.`, `He is more of a family friend.`],
  ['phone', `This message says "It is done". What was done?`, `You know what was done.`, `The washing up.`],
  ['prints', `Your fingerprints were all over that car. Explain that to me.`, `I took it.`, `I admired it. With my hands.`],
  ['prints', `There is a perfect print of your thumb on the inside of the window. The inside. How?`, `I was sitting in it.`, `It might have been my car once.`],
  ['prints', `Did you know that you left half a packet of mints?`, `They are mine.`, `I do not eat mints.`],
  ['prints', `You wiped the wheel, and the handle, and the mirror. You did not wipe the seat belt button. Why did you put a seat belt on?`, `Habit. I always wear one.`, `That could be anybody's thumb.`],
  ['any', `Let us start somewhere easy. Where were you at the time?`, `There. Where you think I was.`, `At home. In bed. With a book.`],
  ['any', `Why? I do not need it for the file. I would just like to know.`, `I needed the money, and I was angry.`, `There is no "why", because I did not do it.`],
  ['any', `Has anybody promised you anything to keep quiet?`, `Yes. And I am tired of keeping quiet.`, `No. There is nothing to keep quiet about.`],
  ['any', `Who was with you?`, `Nobody. It was only me.`, `Nobody was with me, because I was not there.`],
  ['any', `You have been in that chair before. You know how this goes. Why are you here again?`, `Because I have not learned.`, `Because you keep putting me in it.`],
  ['any', `If I ring your friends tonight, what are they going to tell me about how you have been lately?`, `That I have not been myself.`, `That I am a delight.`],
  ['any', `Is there anything in your home that you would like to tell me about before my officers find it?`, `The bag under the stairs.`, `There is some washing up.`],
  ['any', `Do you know how they are? The person this happened to? You have not asked.`, `No. I was afraid to ask. How are they?`, `I do not know who you mean.`],
  ['any', `You are sweating, and it is freezing in here. I have been asking about the heating for two years. What is the matter?`, `I did something terrible.`, `I run hot.`],
  ['any', `What will you say to your mother?`, `The truth. She will know anyway.`, `That you have made a mistake.`],
  ['any', `If you could go back to that morning, would you do anything differently?`, `All of it.`, `I would have the other cereal.`],
  ['any', `I am going to leave this photograph here while I get a coffee. Is there anything you want to say about it when I come back?`, `Yes. I did that.`, `It is a bit out of focus.`],
];
export const HEARD = {
  admitted: [`He writes it down slowly. "Thank you. That took some nerve, and I will tell the judge so."`, `He stops writing. He looks, for a second, like somebody's father. "All right," he says. "All right. Good."`, `"I had a bet on with the sergeant," he says. "I said you would tell me the truth. Thank you for that."`, `He turns the page over and lays the pen down on it. "It is better out," he says. "It does not feel like it. It is."`],
  believed: [`A long look. Then he turns the page. "Fine. We will check that."`, `"Hm," he says. He crosses something out. He does not look pleased about crossing it out.`, `He looks through the window at somebody you cannot see, and shakes his head very slightly. "Go on, then."`, `"Do you know, I almost had you down for that one," he says, and moves a photograph to a different pile.`],
  caught: [`"See, that is funny, because this says otherwise." He slides a photograph across the table. "You have just lied on tape."`, `He lets it sit there. Then he presses a button on a very old laptop, and there you are. "Shall I ask that one again?"`, `"No," he says, quite kindly. "Try it once more, but imagine I already know the answer. Because I do."`, `He reads you one line from a sheet of paper. It is dated, it is signed, and it makes what you just said impossible.`],
  silent: [`The recorder hums. "For the tape: no reply."`, `He waits. He is good at waiting. So, it turns out, are you.`, `"That is your right," he says, and writes down the time. It takes him a while. He writes down the seconds.`, `"I will put you down as a maybe," he says, and turns the page.`],
};

// ---------- Bail ----------
export const FEARS: Record<'run' | 'danger' | 'record' | 'meddle', string[]> = {
  run: [`The defendant has money and a fast car, your honour. What is stopping them being on a plane by tonight?`, `There is a private airfield twenty minutes from this room, and the defendant knows the way to it.`, `We found a packed bag. It had a toothbrush in it, and a phrase book.`],
  danger: [`Look at what is on this charge sheet. The public should not have to share a street with the defendant.`, `There are people in this city who are frightened tonight. Some of them are in this room.`, `It took five officers to bring the defendant here, your honour. One of them is still at the hospital.`],
  record: [`This is not the first time the defendant has sat in that chair. Why would this time be any different?`, `I have the defendant's record here. I had to bring it in two trips.`, `The clerk knows how the defendant takes their tea, your honour. That is how often we do this.`],
  meddle: [`We have witnesses who live four streets from the defendant. I would like them to still be willing to come to court.`, `Somebody has already telephoned one of our witnesses and breathed at them. I do not say who.`, `These are ordinary people who have agreed to stand in that box. I am asking the court to look after them.`],
};
export const VOWS: Record<'ties' | 'curfew' | 'unarmed' | 'honest' | 'away' | 'insist', string> = {
  ties: `Everything I own is in this city. Take my passport`, curfew: `I will wear a tag, and be indoors from eleven until five`, unarmed: `I will not carry a weapon while I wait`,
  honest: `I have let this court down before. I know what it costs`, away: `I will not go near a single one of the witnesses`, insist: `I have done nothing wrong, and this is a waste of my time`,
};
export const VOW_BACK = {
  good: [`"That," says the judge, "is the first sensible thing I have heard this morning."`, `The judge nods, and writes it down, and underlines it.`, `"Yes. That is what I was hoping somebody would say."`],
  fine: [`"Noted. Break that, and you will be back here within the hour."`, `"Very well. It is not quite what I asked, but I will have it."`, `The judge looks at you over a pair of glasses. "I will hold you to that."`],
  bad: [`"I would think very carefully about your tone."`, `"A waste of your time," says the judge, slowly, writing it down. "I see."`, `Somewhere behind you, somebody puts their head in their hands. You think it was your lawyer.`],
};

// ---------- Before the trial ----------
/** Why it is not happening today. Months of each. */
export const DELAYS: string[] = [
  `The laboratory is running late. There are nine hundred cases in front of yours, and one microscope.`, `The judge is having a knee done. The court wishes the knee well.`,
  `There is water coming through the ceiling of Court Two, so Court Two is in here, so you are not.`, `The prosecution has found four more boxes of papers. Somebody has to read them. It is going to be your lawyer.`,
  `One of the main witnesses has gone to sea. They are expected back when the fish are.`, `The court has no courtroom free. It has nine courtrooms and eleven murders.`,
  `The prosecutor has been promoted. The new prosecutor would like to start again from page one.`, `The file has been sent to the wrong city. It has been very well looked after there.`,
  `Your lawyer has two trials on the same day and only one body.`, `The court staff are on strike. You can hear them outside. They have a drum.`,
  `The expert's report has come back with the wrong name on it. It is very thorough. It is about somebody called Malcolm.`, `A key witness has had a baby. It is a girl. The court sends its love, and a new date.`,
  `There is an election coming, and nobody wants this on the front page until after it.`, `The computer that holds the evidence has asked for a password that belonged to a man who has retired. He is being looked for. He is on a canal boat.`,
  `The interpreter turned out to speak a different language. It is a lovely language. It is not the right one.`, `Both sides have asked for more time. It is the first thing they have agreed on.`,
];
// ---------- Who started it ----------
export const STARTED = {
  ask: `Before we do anything else. There were two of you in that fight, and I have only got one of you in front of me. Who started it?`,
  them: `They did. They came at me, and I defended myself.`, near: `They were coming for me. I hit them before they could hit me.`, you: `I did.`, silent: `I would rather not say.`,
  dropped: [`He turns a page round so that you can read it. "This is {who}. They say exactly the same thing. So does the next one." He closes the file. "Nobody is going to stand up in court and say you should have let them. Go home. Put something cold on that."`, `"I have been doing this for a long time," he says, "and I have watched this four times now. They hit you. You stopped them. That is the end of it, as far as I am concerned."`],
  backed: [`"That is what it looks like to me as well," he says. "But looking like it is not the same as being able to prove it, so somebody else will have to decide." He writes it down, all of it, word for word.`, `He nods, slowly. "I will put that at the top," he says. "The judge should read that part first."`],
  alone: [`"I have only got your word for that," he says. "I am not saying I do not believe it. I am saying that I have only got your word for it."`, `"Everybody who sits there tells me the other one started it," he says. "Sometimes it is even true. Nobody saw. I am sorry."`],
  caught: [`He puts his pen down. "I have got {n} who watched it from the beginning, and not one of them says that. Do you want to have another go?"`, `"No," he says. "You started it. I know that, and now I know that you will tell me something else. That is useful, thank you."`],
  honest: [`He looks up. "Do you know how often somebody says that to me? In that chair?" He writes it down. "Twice," he says.`],
  quiet: [`"All right," he says. "But if you say it for the first time in a courtroom, in front of twelve people, they are going to wonder why you did not say it to me."`],
};
/** Once you have said that you were in the fight, this is what he asks about. `bad` is when the straight answer does you no good. */
export type Fact = 'any' | 'gun' | 'theirgun' | 'after' | 'clean' | 'back' | 'stood' | 'foes' | 'hurt' | 'nohurt' | 'words' | 'dead' | 'you';
export const FIGHT_ASKED: { when: Fact; bad?: boolean; ask: string; straight: string; dodge: string }[] = [
  { when: 'gun', bad: true, ask: `They had nothing in their hands. We looked. Did you know that, when you used what you used?`, straight: `Not until afterwards.`, dodge: `They had a knife. I saw it. Have you looked properly?` },
  { when: 'theirgun', ask: `We found a gun next to them, and it had been fired. Tell me about that.`, straight: `They fired it at me. I can still hear it.`, dodge: `I did not see any gun.` },
  { when: 'after', bad: true, ask: `They had stopped. They had turned away. What happened next?`, straight: `I carried on. I should not have done.`, dodge: `Nothing. That was the end of it.` },
  { when: 'clean', ask: `What did you do when they stopped?`, straight: `I stopped as well.`, dodge: `I do not remember.` },
  { when: 'back', ask: `Show me where you were standing when it began. And now show me where it finished.`, straight: `There, and there. I was going backwards. They kept coming.`, dodge: `It was all in the same place, I think.` },
  { when: 'stood', bad: true, ask: `Was there anywhere that you could have gone?`, straight: `Yes. I did not think of it in time.`, dodge: `No. There was a wall behind me.` },
  { when: 'foes', ask: `How many of them were there?`, straight: `More than one. I stopped counting when they got to me.`, dodge: `Just the one. I can look after myself.` },
  { when: 'hurt', ask: `The doctor sent me a list. Do you want to tell me how you got those?`, straight: `From them. In that order.`, dodge: `I fell over.` },
  { when: 'nohurt', bad: true, ask: `You have not got a mark on you. Not one. How is that?`, straight: `They missed, and I was lucky.`, dodge: `It is all on the inside.` },
  { when: 'words', bad: true, ask: `What happened before the first punch? The bit that nobody ever tells me about.`, straight: `I had wound them up. That is true.`, dodge: `Nothing happened before it. It came out of the blue sky.` },
  { when: 'dead', bad: true, ask: `They did not get up again. You know that, do you not?`, straight: `I know. I think about it all the time.`, dodge: `They were fine when I left.` },
  { when: 'you', bad: true, ask: `So why did you do it?`, straight: `I lost my temper. There is not any more to it than that.`, dodge: `They were about to do it to me.` },
  { when: 'any', ask: `Had the two of you ever met before?`, straight: `No. I had never seen them before that.`, dodge: `I meet a lot of people.` },
  { when: 'any', ask: `Is there anything about it that you would do differently?`, straight: `I would have crossed the road when I saw them.`, dodge: `I would have worn older shoes.` },
];
export const FIGHT_HEARD = {
  straight: [`He nods, and writes it down, and does not say what he thinks about it. But he does nod.`, `"Thank you," he says. "That is what the others said as well. I like it when it is what the others said as well."`, `He reads it back to you. It sounds worse, read out loud. It also sounds true.`],
  bad: [`"That is not going to help you," he says, "but I am glad you said it." He underlines it. Once, not twice.`, `He writes it down. "You could have told me something else, there," he says. "Most people do. The jury will hear that you did not."`],
};
/** The judge on a small case, when it is this plain. */
export const THROWN_OUT = [`The judge reads one page, and then goes back and reads it again. "This says that they attacked you, and that people saw them do it. Why are you here? Why are any of us here? Dismissed."`, `"I have a statement from a witness who says that you were hit first, and that you stopped when they did." The judge looks at the prosecutor over a pair of glasses. "I would like my morning back. Dismissed."`];
export const NOT_THROWN = [`"You say that you were defending yourself," says the judge. "Very well. Then we will hear about it properly, and I will be the one who decides."`];
export const LET_OFF = [`"They started it," says the judge. "You finished it. I have looked very hard for a crime in between those two things, and I have not found one. Not guilty."`, `"I would have done the same, and I have a bad knee," says the judge. "Not guilty. Put something cold on that eye."`, `"The law does not ask you to stand still," says the judge. "Not guilty. Next, please."`];
/** Somebody who was there when it began, called by your side. */
export const SAW_IT = [`"The other one came over," says the witness, "and just went for them. No reason. I remember thinking: somebody ought to do something. And then the defendant did."`, `"I was at the bus stop. I had a very good view. It is a very slow bus." The witness points at the photograph of the other one. "That one swung first. I will say it as many times as you like."`, `"I rang the police myself," says the witness. "It is on the recording. I say 'they have just hit somebody', and I am talking about the OTHER one."`, `"The defendant said 'I do not want any trouble'. I heard it. And then they got trouble." One of the jury underlines something twice.`];
export const SAW_YOU = [`"Who started it?" asks Ms. Reyes. The witness looks at you, and then at the floor. "They did," they say, and they are pointing at you. Ms. Reyes sits down, very carefully, as if the chair might go off.`];
export const BRUISES = [`The photographs go along the row, one at a time. The bruises are the colour of a bad banana. Nobody in the jury looks at you while they are passing them. They all look at you afterwards.`, `A doctor reads out the list. It is a longer list than you remembered. "And these were on the defendant?" asks the judge. "These," says the doctor, "were all on the defendant."`];
export const PAST_BAD = [`Ms. Reyes reads out three dates. Three other people, three other pavements. "Always the same story," she says. "They came out of nowhere." The prosecutor objects. The judge thinks about it, and lets it stay.`, `"Would you tell the court," asks Ms. Reyes, "who that person works for?" There is a name. Everybody in the room has heard the name. Somebody in the jury moves their bag closer.`];
export const PAST_GOOD = [`It turns out that they run a choir. The choir is here. The choir is sitting in the gallery, in a row, looking at you.`, `The prosecutor stands up, delighted. "Since my friend has raised it: eleven years as a volunteer. No arrests. Not so much as a parking ticket." You feel the room move away from you.`];
export const LESSER = `"On the charge of murder," says the foreman, "not guilty." You hear it, and you start to stand up. "On the charge of manslaughter: guilty. We think they started it. We do not think that they had to die for it."`;
export const SELF_DIRECTION = `"Nobody has to stand still and be hurt," the judge tells the jury. "If you think that the defendant was, or may have been, defending themselves, and did no more than they had to in that moment, then it is not a crime at all. It is not for the defence to prove it. It is for the prosecution to prove that it is wrong. Now ask yourselves two things. Who started it? And was it too much?"`;

export const JURORS: { says: string; lean: -1 | 0 | 1 }[] = [
  { says: `"My house was burgled last year. They took the kettle. Who takes a kettle?"`, lean: -1 }, { says: `"My brother was in prison for three years for something he did not do. So I listen to the details, now."`, lean: 1 },
  { says: `"If the police have gone to all this trouble, there must be something in it."`, lean: -1 }, { says: `"I mark exam papers. I do not give anybody a mark they have not earned. Either way."`, lean: 0 },
  { says: `"I do not really trust uniforms. I was a traffic warden. I know what goes on."`, lean: 1 }, { says: `"I have a very good feeling about people. I had one about you when I walked in."`, lean: -1 },
  { says: `"I should like to hear everything first. Is that all right? Is that the answer you wanted?"`, lean: 0 }, { says: `"I watch a lot of crime programmes. It is always the one with the money."`, lean: -1 },
  { says: `"I referee children's football. I have been shouted at by experts. You will have to actually prove it."`, lean: 1 }, { says: `"Will there be lunch? Then I am completely open-minded."`, lean: 0 },
  { says: `"An eye for an eye, my nan used to say. She was not a very nice woman, but she was right."`, lean: -1 }, { says: `"I repair watches. If one small piece does not fit, then it does not go."`, lean: 1 },
  { says: `"I have to be honest, I saw this on the news, and I have already told my husband what I think."`, lean: -1 }, { says: `"I was a witness once. I was completely certain. I was completely wrong. I still think about him."`, lean: 1 },
  { says: `"I will do what the judge says to do. That is what it is for, is it not?"`, lean: 0 }, { says: `"I teach statistics. I am a great deal of fun at parties."`, lean: 1 },
];
export const OPENINGS = [
  `"This is not a complicated case," says the prosecutor. "It is a sad one. Somebody decided that what they wanted mattered more than another person. You will hear from the people who were there."`,
  `The prosecutor puts one photograph on an easel and does not say anything about it for a whole minute. Then: "By the end of this trial, you will know exactly how that happened, and who did it."`,
  `"The defence will tell you about street lamps, and glasses, and clocks," says the prosecutor. "Please listen carefully to all of it. And then ask yourselves why every single road still leads to that chair."`,
  `"I have done this for twenty-two years," says the prosecutor, "and I have never got used to the first morning. There is an empty seat in this room. I would like you to look at it from time to time."`,
];

export const THEORIES = {
  other: { label: `They have the wrong person`, says: `"Somebody did this. It was not the person in that chair. Watch the witnesses, and ask yourselves what they could really see."` },
  doubt: { label: `They cannot prove it`, says: `"I do not have to tell you who did it. I do not have to tell you anything. They have to prove it, and I do not think that they can."` },
  reason: { label: `It happened, but not the way they say. (Lighter if you lose)`, says: `"We will not waste your time by pretending. Something terrible happened. But it was not the thing on that piece of paper, and the difference matters."` },
  defence: { label: `It was self-defence`, says: `"They will tell you what my client did. Ask them what happened in the ten seconds before that. Ask every one of them. My client did not go looking for this. It came looking for my client."` },
} as const;
export type Theory = keyof typeof THEORIES;

/** Things that happen, because courts are full of people. */
export type EventId = 'asleep' | 'ill' | 'alarm' | 'late' | 'hidden' | 'shout' | 'paper' | 'gone' | 'tears' | 'dark';
export const EVENTS: Record<EventId, string> = {
  asleep: `Juror number eight is asleep. It is a juror who had been writing "liar" next to things. The judge sends them home, and a reserve takes the seat.`,
  ill: `Juror number three has been taken ill with something they ate in the court canteen. A reserve takes the seat. The canteen has no comment.`,
  alarm: `The fire alarm goes off. Everybody stands in the car park for forty minutes: the judge, the jury, the witness and you. Somebody shares out some crisps. It is hard to hate a person after that.`,
  late: `The doors at the back open. The prosecutor whispers to somebody, and then stands. "Your honour, a new witness came forward last night. We would like to call them." Your lawyer is already on their feet. The judge allows it.`,
  hidden: `Your lawyer has found a sheet of paper at the bottom of box nine: a statement nobody told you about. It helps you. The judge reads it twice, and then looks at the prosecutor for a very long time.`,
  shout: `"MURDERER!" shouts somebody in the gallery, and has to be carried out by the arms. The jury has been told to forget it. The jury has not forgotten it.`,
  paper: `Your face is on the front of this morning's paper, and the headline is one word long. The judge asks if any of the jury have seen it. Eleven of them say no. One of them has it under their chair.`,
  gone: `The next witness is not here. They were here this morning. Their coat is here. The judge will have the statement read out instead: nobody can question a sheet of paper, but then nobody has to believe one either.`,
  tears: `A woman you have never met is waiting in the corridor. She does not shout. She holds the door open for you. You think about it for the whole of the next hour, and the jury sees you thinking.`,
  dark: `The lights go out. In the dark, somebody says "Well, this is what it was like for the witness," and it is a juror who says it.`,
};

/** The prosecutor's turn to ask you. Best answer first; they are shuffled. */
export const GRILL: { ask: string; good: string; risky: string; bad: string }[] = [
  { ask: `You expect these twelve people to believe that you were just unlucky?`, good: `I expect them to look at the evidence. That is all I am asking.`, risky: `Yes. I have been unlucky all my life.`, bad: `I do not care what they believe.` },
  { ask: `Where were you at {hour}?`, good: `I have told you, and it is the same answer I gave the police.`, risky: `I cannot remember exactly. It was {months} ago.`, bad: `Where were you?` },
  { ask: `You have a temper, do you not?`, good: `Sometimes. Most people have. I did not hurt anybody.`, risky: `No. Never.`, bad: `Do NOT tell me I have a temper!` },
  { ask: `How did you make your money?`, good: `I own businesses. The books are there. Please read them.`, risky: `Hard work.`, bad: `How do you think?` },
  { ask: `Why did you run?`, good: `I was scared, and it was stupid, and I have regretted it ever since.`, risky: `I was not running. I was in a hurry.`, bad: `You would have run as well, if you had seen them.` },
  { ask: `Are you sorry?`, good: `I am sorry for what that family has been through. I did not cause it.`, risky: `I have got nothing to be sorry for.`, bad: `Sorry that I got caught up in this circus.` },
  { ask: `So every one of these witnesses is wrong, and you are right?`, good: `I think that they are honest people who made a mistake.`, risky: `Yes.`, bad: `They were paid. All of them.` },
  { ask: `You have been arrested before. More than once. Is that a coincidence?`, good: `No. I have made mistakes. This is not one of them.`, risky: `The police know my car.`, bad: `They have got it in for me, and so have you.` },
  { ask: `Look at this photograph. Look at it, please. What do you see?`, good: `Somebody's child. I wish I could help you. I was not there.`, risky: `I would rather not look at that.`, bad: `I see a photograph.` },
  { ask: `Who could have done it, if it was not you?`, good: `I do not know. It is not my job to guess, and it would not be fair to.`, risky: `Ask the person who told them it was me.`, bad: `Have you looked at your star witness?` },
  { ask: `Did you ever own a jacket like the one in the picture?`, good: `Yes. So does half the city. I got mine in the sale.`, risky: `I do not remember every jacket I have owned.`, bad: `No comment.` },
  { ask: `Would you lie to stay out of prison?`, good: `I think that most people would be tempted. I am not lying to you.`, risky: `I would never lie.`, bad: `Would you not?` },
  { ask: `You have been very calm today. Is that because you do not care?`, good: `It is because I am terrified, and this is what it looks like.`, risky: `My lawyer told me to be calm.`, bad: `It is because this is boring.` },
  { ask: `Your friends call you generous. Did you offer anybody money to keep quiet?`, good: `No. And if anybody says so, please ask them to come and say it here.`, risky: `I lend people money all the time.`, bad: `Only what they asked for.` },
];
/** When you say that it was self-defence, these are the questions. The best answer is the one that is true. */
export const GRILL_FIGHT: { when: 'any' | 'back' | 'stood' | 'gun' | 'after' | 'clean' | 'foes' | 'alone' | 'hurt' | 'nohurt'; ask: string; good: string; risky: string; bad: string }[] = [
  { when: 'back', ask: `You could have walked away. Why did you not simply walk away?`, good: `I did walk away. They came after me.`, risky: `I do not like to be pushed about.`, bad: `Why should I?` },
  { when: 'stood', ask: `You could have walked away. Why did you not simply walk away?`, good: `There was no time. It was one second, and then it was happening.`, risky: `I thought that they would stop.`, bad: `I do not walk away from anybody.` },
  { when: 'gun', ask: `They had their bare hands. You had a gun. Was that fair?`, good: `No. I was terrified, and I had one, and I will think about it for the rest of my life.`, risky: `I did not know what they had.`, bad: `It is not supposed to be fair.` },
  { when: 'after', ask: `They had stopped. They had turned round. Why did you carry on?`, good: `I did not know that it was over. I should have stopped, and I am sorry that I did not.`, risky: `It all happened very fast.`, bad: `They had it coming.` },
  { when: 'clean', ask: `How did you know when to stop?`, good: `When they stopped, I stopped. That was all I wanted.`, risky: `I just did.`, bad: `I got tired.` },
  { when: 'foes', ask: `You managed very well, against that many. You must have been enjoying it.`, good: `I was counting them, and hoping that somebody would come.`, risky: `I had luck on my side.`, bad: `There should have been more of them.` },
  { when: 'alone', ask: `Nobody else saw them start it. We have only your word. Why should these people take your word?`, good: `I cannot make them. I can only tell them what happened, and I have told it the same way every time.`, risky: `Because it is true.`, bad: `Because yours is worse.` },
  { when: 'hurt', ask: `You say that you were frightened. Of what, exactly?`, good: `Of the next one. You have seen the photographs. That was what they had done already.`, risky: `Of dying.`, bad: `I never said that I was frightened.` },
  { when: 'nohurt', ask: `There was not a mark on you. Not one. Were you really in danger?`, good: `I was lucky. I did not know that I was going to be lucky.`, risky: `They missed.`, bad: `They were not very good at it.` },
  { when: 'any', ask: `What did you say to them, just before it started?`, good: `I said that I did not want any trouble. I meant it.`, risky: `I do not remember saying anything.`, bad: `Nothing that I can repeat in here.` },
  { when: 'any', ask: `If you were the victim, why were you not the one who rang the police?`, good: `I had my hands full. As soon as I did not, I should have rung. I know that.`, risky: `Somebody else was already ringing them.`, bad: `I sort out my own problems.` },
];
/** If you said one thing in the interview and it was not true. */
export const GRILL_LIED = { ask: `You told Detective Okafor something in that interview that was not true. I have the tape. Were you lying then, or are you lying now?`, good: `Then. I was frightened. I should have told him the truth, and I am telling it now.`, risky: `He misunderstood me.`, bad: `Everybody lies to the police.` };
export const GRILL_CONFESSED = { ask: `You told Detective Okafor that you did it. Those were your words. Shall I play them?`, good: `You do not need to. I said it. I would like to explain what happened.`, risky: `I had not slept. I would have said anything.`, bad: `That was not me on the tape.` };

export const FRIEND = {
  good: [`"They fixed my boiler," says your friend, "in the middle of the night, in the snow. They were not very good at it. But they came." You see two of the jury write it down.`, `Your friend turns to the jury and simply talks to them, the way you would at a bus stop. When it is over, one of the jurors says "thank you" out loud.`, `"I have known them a long time," says your friend, "and I would leave my children with them. I have done. They came back with a drum, but they came back."`],
  bad: [`"They are a very good person," says your friend. "Apart from the thing with the boat." Nobody in the room had known about the thing with the boat.`, `The prosecutor asks your friend how much money they owe you. It is quite a lot. It is said out loud, with the cents.`, `"They would never hurt anybody," says your friend, "who did not have it coming." The prosecutor sits down again. There is nothing to add.`],
};
export const SIGHTING = `"It was not them," says the passer-by your investigator found. "I was as close as I am to you. It was somebody taller, with a beard. I rang the police about it that same night. Nobody ever rang me back." The prosecutor has no questions, and looks as if they would like to have several.`;
export const MEMORY_EXPERT = `The professor shows the jury a short film of a man stealing a bag, then five photographs, and asks them to pick him out. Seven of the twelve put their hands up for the same photograph. "He is not any of them," says the professor. You could hear a pin.`;

export const CLOSINGS = {
  gaps: { label: `Go through the holes, one by one`, says: `You take them through it: every "maybe", every "about", every drawer that was not locked.` },
  heart: { label: `Speak to them as people`, says: `You put your notes down, and you talk to them. You can see which of them look back.` },
  innocent: { label: `Look them in the eye and say you did not do it`, says: `"I did not do this." You do not say very much else. It is a gamble on what they think of you by now.` },
  fear: { label: `Ask them what they would have done`, says: `"It is dark, or it is noisy, and somebody you have never met is coming at you," you say. "You have got one second. You have had all week to think about mine. What would you have done?"` },
  sorry: { label: `Say that you are sorry. (Much lighter if you lose)`, says: `You turn round, and you say it to the family and not to the jury. The judge puts down the pen to listen.` },
} as const;
export type Closing2 = keyof typeof CLOSINGS;
export const DIRECTIONS = [
  `"Members of the jury," says the judge, "if you are sure, you must convict. If you are not sure, you must not. 'Probably' is not a kind of sure."`,
  `"You have heard about mistakes," the judge tells the jury. "An honest witness can be a mistaken one. A convincing witness can be a mistaken one. Think about the light, the distance and the time, and then think about them again."`,
  `"You are not here to decide if you like the defendant," says the judge. "I have been doing this for thirty years and I have liked some dreadful people."`,
];
/** Notes the jury passes out. {name} is the witness they are asking about. */
export const NOTES = {
  good: [`A note comes out: "Could we hear {name} again? We do not think it adds up."`, `A note comes out: "If we only think it was the defendant, is that enough?" The judge writes back one word. It is "No".`, `A note: "Please could we have a map, a torch and a tape measure."`],
  bad: [`A note comes out: "Could we hear {name} again? Some of us were crying the first time."`, `A note: "How long do people usually get for this?" The judge writes back that it is none of their business. It is not a good sign.`, `A note: "Can we ask the defendant to stand up again? We want to look at something."`],
  odd: [`A note comes out: "We need more biscuits, and juror nine needs to stop."`, `A note comes out. It is a drawing of a horse. Nobody can explain it. It is quite a good horse.`, `A note: "We are not arguing. We want you to know that if you can hear shouting it is about something else."`],
};

export const FAMILY = [
  `Somebody stands up at the back with a piece of paper, and then does not read from it. "I just keep putting the kettle on for two," they say.`, `A man comes to the front. He has practised this. He gets through one line of it, and gives the paper to the clerk, and the clerk reads out the rest.`,
  `"I am not angry," says the woman in the grey coat. "I was angry for a long time. I would only like you to know what it cost." Then she tells you what it cost. It takes eleven minutes.`, `A letter is read out. It is from a child. Everybody looks at the floor, the judge included.`,
];
export const PLEAS = {
  sorry: { label: `Say that you are sorry, and mean it`, says: `It is a short speech. You do not look up until the end of it. "Thank you," says the judge.`, k: 0.84 },
  work: { label: `Tell them who you employ, and who depends on you`, says: `Your lawyer hands up forty letters from people who work for you. One of them is in crayon.`, k: 0.88 },
  hard: { label: `Tell the judge about the life you came from`, says: `You had not planned to say most of it. The stenographer stops typing for a moment and then has to catch up.`, k: 0.9 },
  proud: { label: `Say that you would do it again`, says: `You hear your lawyer breathe out through their nose, slowly, for a long time.`, k: 1.2 },
} as const;
export type Plea2 = keyof typeof PLEAS;
export const REMARKS = [
  `"I have thought about this for some time,"`, `The judge moves a glass of water one inch to the left. "I will not make a speech,"`, `"You are cleverer than this,"`, `"There is nothing I can say that will put it right, so I will only say the number,"`,
];
