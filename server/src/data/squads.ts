import type { TeamShort } from '@ipl/shared';

export interface Squad {
  /** Batting order, 11 players. */
  batting: string[];
  /** Five bowlers who share the 20 overs (4 each). */
  bowling: string[];
}

/** Indicative IPL 2025 playing XIs, used only by the match simulator. */
export const SQUADS: Record<TeamShort, Squad> = {
  CSK: {
    batting: ['Ruturaj Gaikwad', 'Devon Conway', 'Rachin Ravindra', 'Shivam Dube', 'Ravindra Jadeja', 'MS Dhoni', 'Vijay Shankar', 'R Ashwin', 'Noor Ahmad', 'Khaleel Ahmed', 'Matheesha Pathirana'],
    bowling: ['Khaleel Ahmed', 'Matheesha Pathirana', 'Noor Ahmad', 'R Ashwin', 'Ravindra Jadeja'],
  },
  MI: {
    batting: ['Rohit Sharma', 'Ryan Rickelton', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya', 'Naman Dhir', 'Will Jacks', 'Mitchell Santner', 'Deepak Chahar', 'Trent Boult', 'Jasprit Bumrah'],
    bowling: ['Trent Boult', 'Deepak Chahar', 'Jasprit Bumrah', 'Hardik Pandya', 'Mitchell Santner'],
  },
  RCB: {
    batting: ['Virat Kohli', 'Phil Salt', 'Devdutt Padikkal', 'Rajat Patidar', 'Liam Livingstone', 'Jitesh Sharma', 'Tim David', 'Krunal Pandya', 'Bhuvneshwar Kumar', 'Josh Hazlewood', 'Yash Dayal'],
    bowling: ['Bhuvneshwar Kumar', 'Josh Hazlewood', 'Yash Dayal', 'Krunal Pandya', 'Liam Livingstone'],
  },
  KKR: {
    batting: ['Sunil Narine', 'Quinton de Kock', 'Ajinkya Rahane', 'Venkatesh Iyer', 'Angkrish Raghuvanshi', 'Rinku Singh', 'Andre Russell', 'Ramandeep Singh', 'Harshit Rana', 'Vaibhav Arora', 'Varun Chakaravarthy'],
    bowling: ['Vaibhav Arora', 'Harshit Rana', 'Varun Chakaravarthy', 'Sunil Narine', 'Andre Russell'],
  },
  SRH: {
    batting: ['Travis Head', 'Abhishek Sharma', 'Ishan Kishan', 'Nitish Kumar Reddy', 'Heinrich Klaasen', 'Aniket Verma', 'Kamindu Mendis', 'Pat Cummins', 'Harshal Patel', 'Mohammed Shami', 'Zeeshan Ansari'],
    bowling: ['Mohammed Shami', 'Pat Cummins', 'Harshal Patel', 'Zeeshan Ansari', 'Kamindu Mendis'],
  },
  RR: {
    batting: ['Yashasvi Jaiswal', 'Sanju Samson', 'Nitish Rana', 'Riyan Parag', 'Dhruv Jurel', 'Shimron Hetmyer', 'Wanindu Hasaranga', 'Jofra Archer', 'Maheesh Theekshana', 'Tushar Deshpande', 'Sandeep Sharma'],
    bowling: ['Jofra Archer', 'Maheesh Theekshana', 'Wanindu Hasaranga', 'Tushar Deshpande', 'Sandeep Sharma'],
  },
  DC: {
    batting: ['Faf du Plessis', 'Jake Fraser-McGurk', 'Abishek Porel', 'KL Rahul', 'Axar Patel', 'Tristan Stubbs', 'Ashutosh Sharma', 'Vipraj Nigam', 'Mitchell Starc', 'Kuldeep Yadav', 'Mukesh Kumar'],
    bowling: ['Mitchell Starc', 'Mukesh Kumar', 'Kuldeep Yadav', 'Axar Patel', 'Vipraj Nigam'],
  },
  PBKS: {
    batting: ['Priyansh Arya', 'Prabhsimran Singh', 'Shreyas Iyer', 'Nehal Wadhera', 'Shashank Singh', 'Glenn Maxwell', 'Marcus Stoinis', 'Azmatullah Omarzai', 'Marco Jansen', 'Arshdeep Singh', 'Yuzvendra Chahal'],
    bowling: ['Arshdeep Singh', 'Marco Jansen', 'Azmatullah Omarzai', 'Yuzvendra Chahal', 'Glenn Maxwell'],
  },
  GT: {
    batting: ['Shubman Gill', 'Sai Sudharsan', 'Jos Buttler', 'Shahrukh Khan', 'Rahul Tewatia', 'Washington Sundar', 'Rashid Khan', 'Sai Kishore', 'Mohammed Siraj', 'Prasidh Krishna', 'Ishant Sharma'],
    bowling: ['Mohammed Siraj', 'Prasidh Krishna', 'Ishant Sharma', 'Rashid Khan', 'Sai Kishore'],
  },
  LSG: {
    batting: ['Aiden Markram', 'Mitchell Marsh', 'Nicholas Pooran', 'Rishabh Pant', 'Ayush Badoni', 'David Miller', 'Abdul Samad', 'Shardul Thakur', 'Avesh Khan', 'Ravi Bishnoi', 'Digvesh Rathi'],
    bowling: ['Shardul Thakur', 'Avesh Khan', 'Ravi Bishnoi', 'Digvesh Rathi', 'Aiden Markram'],
  },
};
