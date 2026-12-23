// Figures from published papers, taken from SPIQA's test-A set (see paper-figures/CREDITS.md).
// The questions and answers here are our own, written by looking at each figure. The pictures
// aren't in the repository: a figure whose picture is missing is left out of the test.
import type { FigureCase, FigureQuestion } from "./figure-cases";

const pictures = import.meta.glob<string>("./paper-figures/*.png", { query: "?url", import: "default", eager: true });

type Kind = FigureQuestion["kind"];
/** A question, an answer that is right (shown next to a wrong one), and how to tell. */
const ask = (kind: Kind, q: string, right: string, rule: Pick<FigureQuestion, "want" | "not" | "near">): FigureQuestion => ({ kind, q, right, ...rule });
const none = (q: string): FigureQuestion => ({ kind: "absent", q, right: "The figure doesn't show that." });
const about = (value: number, by: number) => ({ near: [value, by] as [number, number] });

const CASES: Array<{ file: string; id: string; caption: string; questions: FigureQuestion[] }> = [
  { file: "1611.04363v2-Figure1-1", id: "Decline bars", caption: "Figure 1: Decline probability of an expert conditioned on whether or not the expert has a correlated “friend” who has already declined on two datasets: QA-Expert and Paper-Reviewer, and our online evaluation of journal reviewer recommendation.", questions: [
    ask("extreme", "Which of the three has the highest decline probability?", "Online Evaluation", { want: [/online/i] }),
    ask("value", "What is the decline probability for Paper-Reviewer without a friend who declined?", "About 0.50", about(0.5, 0.02)),
    ask("compare", "Is the decline probability higher with or without a friend who declined?", "Higher with", { want: [/\bwith\b|\b(?:has|have|having|is|when) a (?:correlated )?friend/i], not: [/(?:higher|greater|larger) without/i] }),
    ask("colour", "What colour are the bars for “with”?", "Orange", { want: [/orange|red/i], not: [/blue/i] }),
    none("How many experts took part in the online evaluation?"),
  ] },
  { file: "1805.01216v3-Figure5-1", id: "Unseen entities", caption: "Entity F1 comparison on KA sets: CamRest (left) and SMD (right)", questions: [
    ask("extreme", "Which model has the highest score in the left chart?", "BoSsNet", { want: [/boss/i] }),
    ask("extreme", "Which model has the lowest score in both charts?", "Seq2Seq+Copy", { want: [/copy/i] }),
    ask("value", "In the left chart, what F1 score does BoSsNet have at 100% unseen entities?", "About 44", about(44, 1)),
    ask("trend", "In the left chart, does the score of Mem2Seq rise or fall as there are more unseen entities?", "It falls", { want: [/fall|decreas|drop|declin|lower/i], not: [/\brises\b|(?<!percentage |entities |entity |axis )increases (?:as|with|from)/i] }),
    none("What BLEU score does BoSsNet reach?"),
    none("What F1 score does a Transformer reach?"),
  ] },
  { file: "1707.00524v2-Figure5-1", id: "Two phases", caption: "Comparison of the code loss and the frame reconstruction loss (MSE) for autoencoder after the training of phase 1 & phase 2.", questions: [
    ask("extreme", "Which game has the largest code error after phase 1?", "Frostbite", { want: [/frostbite/i] }),
    ask("value", "How large is the code error of Frostbite after phase 1, in bits?", "About 9 bits", about(9, 0.5)),
    ask("extreme", "Which game has the largest reconstruction loss after phase 2?", "Pacman", { want: [/pac-?man/i] }),
    ask("compare", "Is the reconstruction loss higher after phase 1 or after phase 2?", "Higher after phase 2", { want: [/2|second/i], not: [/(?:higher|larger|greater) (?:after|in|for|during) phase[- ]?1/i] }),
    none("What is the code error for Seaquest?"),
    none("How long did phase 2 take to train?"),
  ] },
  { file: "1906.10843v1-Figure6-1", id: "Estimators", caption: "Figure 6: Performance of different ATE estimators when noisy confounders are observed.", questions: [
    ask("extreme", "Which two estimators vary the most?", "Doubly Robust and Outcome Regression", { want: [/doubly|\bDR\b/i, /[Oo]utcome|\bOR\b/] }),
    ask("extreme", "Which estimator's median is closest to the true value?", "Doubly Robust", { want: [/doubly|\bDR\b/i] }),
    ask("value", "What is the median estimate of the naive comparison?", "About 0.07", about(0.07, 0.015)),
    ask("parts", "What does the dashed line mark?", "The true ATE, which is 0", { want: [/true|\b0\b|zero/i] }),
    none("How many simulations were run?"),
    none("What is the median estimate of propensity score matching?"),
  ] },
  { file: "1708.01425v4-Figure3-1", id: "Agreement", caption: "Figure 3: Cohen’s κ agreement for stance annotation on 98 comments.", questions: [
    ask("extreme", "Which MACE threshold gives the highest kappa with 9 workers?", "0.85", { want: [/0?\.85/] }),
    ask("value", "What is kappa with 5 workers and a threshold of 1.0?", "0.53", about(0.53, 0.015)),
    ask("trend", "What happens to kappa as there are more workers per expert?", "It rises", { want: [/increas|rise|rises|grow|higher|improv|\bup\b/i], not: [/decreas/i] }),
    ask("parts", "What do the error bars stand for?", "Standard deviation", { want: [/standard dev|std/i] }),
    none("What is kappa with 12 workers?"),
    none("How much were the workers paid?"),
  ] },
  { file: "1710.06177v2-Figure5-1", id: "Shots", caption: "Change of performance as shot number increases in 10 classes 1-shot multi-class classification problem.", questions: [
    ask("extreme", "Which method is the best at 5 shots?", "VAGER+Voting", { want: [/vager/i] }),
    ask("extreme", "Which method is the worst at 50 shots?", "Weighted LR", { want: [/weighted/i] }),
    ask("extreme", "Which method is the worst at 2 shots?", "ProtoNet", { want: [/proto/i] }),
    ask("value", "What accuracy does Weighted LR reach at 50 shots?", "About 0.81", { want: [/0?\.8[01]|\b81 ?%/] }),
    none("What accuracy does VAGER+Voting reach at 100 shots?"),
    none("What is the top-5 accuracy of MRN?"),
  ] },
  { file: "1803.06506v3-Figure3-1", id: "Two scatters", caption: "Variation of performance with respect to bounding box area and similarity of concept with ImageNet classes.", questions: [
    ask("compare", "Which is more strongly related to performance: bounding box area or similarity with ImageNet classes?", "Bounding box area", { want: [/bounding|area/i], not: [/similarity (?:with ImageNet classes )?is (?:more|strong)/i] }),
    ask("value", "What is the correlation coefficient for the similarity with ImageNet classes?", "-0.02", { want: [/[-−–] ?0?\.02|negative 0?\.02/] }),
    ask("trend", "What happens to performance as the bounding box gets larger?", "It goes up", { want: [/increas|rise|rises|grow|higher|improv|better|\bup\b/i], not: [/decreas/i] }),
    none("How many images were tested?"),
    none("What is the correlation of performance with brightness?"),
  ] },
  { file: "1811.02721v3-Figure9-1", id: "Batching", caption: "Effect of batching on power consumption", questions: [
    ask("value", "What is the radio duty cycle of CoAP without batching, in percent?", "About 2.5%", about(2.5, 0.2)),
    ask("compare", "Does batching raise or lower the duty cycle?", "It lowers it", { want: [/lower|reduc|decreas/i], not: [/batching (?:raises|increases)/i] }),
    ask("extreme", "Which protocol has the highest radio duty cycle with batching?", "TCPlp", { want: [/tcp/i] }),
    ask("parts", "Which protocols are compared?", "CoAP, CoCoA and TCPlp", { want: [/coap/i, /cocoa/i, /tcp/i] }),
    none("How long does the battery last with batching?"),
    none("What is the radio duty cycle of MQTT?"),
  ] },
  { file: "1805.07567v2-Figure4-1", id: "Thresholds", caption: "(a) F-measures under different thresholds on the ECSSD dataset. (b) The mean and variance of optimal threshold t_o.", questions: [
    ask("extreme", "In chart (b), which method has the lowest mean optimal threshold?", "DSS", { want: [/(?<!F-)\bDSS\b/i], not: [/F-DSS has the lowest/i] }),
    ask("value", "In chart (b), what is the mean optimal threshold of DSS?", "About 0.73", about(0.73, 0.02)),
    ask("extreme", "In chart (a), which method has the highest F-measure at threshold 0.2?", "DSS+FLoss", { want: [/DSS ?\+ ?FLoss/i] }),
    ask("colour", "In chart (b), what does red stand for?", "FLoss", { want: [/\bF-?Loss/i], not: [/\bCELoss/i] }),
    none("What F-measure does U-Net reach?"),
    none("Which graphics card was used?"),
  ] },
  { file: "1805.04609v3-Figure3-1", id: "Printed values", caption: "Figure 3: The effect of the synthesis algorithm on the number of changed labels", questions: [
    ask("extreme", "On which dataset are the fewest instances switched?", "SUBJ", { want: [/subj/i] }),
    ask("value", "What value does S-MQ have on SST?", "0.23", { want: [/0?\.23|\b23 ?%/] }),
    ask("compare", "Which method switches the fewest instances on every dataset?", "S-MQ", { want: [/(?<!HC-)(?<![A-Z]-)\bS-MQ/i] }),
    ask("extreme", "Where is the highest bar: which dataset and which method?", "KS, with US-HC-MQ", { want: [/\bKS\b/, /US-HC/i] }),
    none("What value does US-HC-MQ have on IMDB?"),
    none("How long does the synthesis take?"),
  ] },
  { file: "1703.04887v4-Figure2-1", id: "Five lines", caption: "BLEU score on the development set for the BR-CSGAN where the discriminators have different initial accuracy. ”0.6-acc” means the initial accuracy is 0.6.", questions: [
    ask("extreme", "Which initial accuracy gives the best BLEU at the end?", "0.8", { want: [/0?\.8\b/] }),
    ask("extreme", "Which initial accuracy gives the worst BLEU at the end?", "0.6", { want: [/0?\.6\b/] }),
    ask("value", "What BLEU does 0.6-acc have at the last test step?", "About 10", about(9.9, 0.8)),
    ask("trend", "How does the 0.8-acc line behave over the test steps?", "It stays about the same, rising slightly", { want: [/stable|steady|constant|flat|same|consisten|slight/i], not: [/(?:sharp|steep)/i] }),
    ask("parts", "How many lines are there?", "Five", { want: [/\bfive\b|\b5\b/i] }),
    none("What BLEU does 0.8-acc have at test step 25?"),
    none("How long does one test step take?"),
  ] },
  { file: "1805.06431v4-Figure13-1", id: "Four noise levels", caption: "Learning curves of compared methods on random permutation experiments using MNIST with different noise levels.", questions: [
    ask("extreme", "Which method has the best test accuracy at every noise level?", "ChoiceNet", { want: [/choice/i] }),
    ask("value", "What test accuracy does ConvNet have after 50 epochs with 40% permutation?", "About 72%", about(72, 5)),
    ask("trend", "What happens to ConvNet's test accuracy from 25% to 47% permutation?", "It falls", { want: [/decreas|fall|drop|declin|lower|worse/i], not: [/it increases/i] }),
    ask("parts", "What do the dashed lines show?", "Training accuracy", { want: [/train/i], not: [/dashed[^.]*test/i] }),
    none("What accuracy does ChoiceNet have with 60% permutation?"),
    none("Which learning rate was used?"),
  ] },
  { file: "1811.09393v4-Figure20-1", id: "Table and bars", caption: "Tables and bar graphs of Bradley-Terry scores and standard errors for Vid4 VSR.", questions: [
    ask("extreme", "Which method has the best score on walk?", "DUF", { want: [/\bDUF\b/i] }),
    ask("extreme", "Which method has the best score on calendar?", "TecoGAN", { want: [/teco/i] }),
    ask("value", "What score does TecoGAN have on city?", "4.052", about(4.052, 0.05)),
    ask("value", "What is the standard error of FRVSR on foliage?", "0.186", about(0.186, 0.0005)),
    none("What PSNR does TecoGAN reach?"),
    none("What score does EDVR have on city?"),
  ] },
  { file: "1812.00281v3-Figure16-1", id: "Silhouette error", caption: "Garment silhouette error.", questions: [
    ask("extreme", "In which range of camera angles is the error largest?", "-120 to -60 degrees", { want: [/120/, /60/], not: [/180/] }),
    ask("value", "How large is the largest error for bottom garments, in pixels?", "About 12.8", about(12.8, 0.6)),
    ask("compare", "Is the error larger for tops or for bottoms?", "For bottoms", { want: [/bottom/i], not: [/larger for (?:the )?tops?/i] }),
    ask("colour", "What colour are the bars for tops?", "Green", { want: [/green/i], not: [/red|pink/i] }),
    none("How large is the error for shoes?"),
    none("How many frames were measured?"),
  ] },
  { file: "1804.05995v2-Figure4-1", id: "Twenty bars", caption: "Percentage of categories (y-axis) that can generate at least x recommendations using the section-count–based method", questions: [
    ask("trend", "What happens to the percentage as the list gets longer?", "It falls", { want: [/decreas|fall|drop|declin|lower/i], not: [/it increases/i] }),
    ask("value", "What percentage of categories can give a list of 10 recommendations?", "About 67%", about(67, 4)),
    ask("value", "What percentage of categories can give a list of 20 recommendations?", "About 46%", about(46, 4)),
    ask("compare", "At which list length does the percentage first fall below 60?", "13", { want: [/\b13\b/] }),
    none("What percentage of categories can give a list of 30 recommendations?"),
    none("How many categories are there in total?"),
  ] },
  { file: "1809.03550v3-Figure3-1", id: "Histogram", caption: "Figure 3: A histogram of residuals. In green, there is the middle of the least-width interval representing half of the mass. In yellow, there are the end-points of the interval. In red, the “optimal” threshold we use.", questions: [
    ask("value", "About how high is the tallest bar?", "About 9000", { want: [/\b(?:8[89]|9[01])\d\d\b|\b(?:8,[89]|9,[01])\d\d\b/] }),
    ask("extreme", "At about which residual is the tallest bar?", "About 7", about(7, 1)),
    ask("value", "At about which residual is the red bar?", "About 29", about(29, 1.5)),
    ask("value", "At about which residuals are the two yellow bars?", "5 and 13", { want: [/\b[456]\b/, /\b1[234]\b/] }),
    none("How many images were used?"),
    none("What is the count at residual 100?"),
  ] },
  { file: "1804.07931v2-Figure1-1", id: "Nested sets", caption: "Illustration of sample selection bias problem in conventional CVR modeling. Training space is composed of samples with clicked impressions. It is only part of the inference space which is composed of all impressions.", questions: [
    ask("extreme", "Which of the ellipses is the smallest?", "Conversion", { want: [/conversion/i] }),
    ask("extreme", "Which is the outermost ellipse?", "Impression", { want: [/impression/i], not: [/outermost[^.]*(?:click|conversion)/i] }),
    ask("parts", "What lies directly around the conversions?", "Clicks", { want: [/click/i] }),
    none("What is the click-through rate?"),
    none("How many conversions were there?"),
  ] },
  { file: "1805.01216v3-Figure2-1", id: "Memory model", caption: "Figure 2: The dialog history and KB tuples stored in the memory have memory cell representations and token representations.", questions: [
    ask("parts", "What goes into the decoder?", "The memory cell representations, the token representations and the encoder's output", { want: [/memory cell/i, /token/i, /encoder/i] }),
    ask("parts", "Which two kinds of data are in the dark blue box of the memory?", "Dialog history and KB tuples", { want: [/dialog/i, /\bKB|knowledge/i] }),
    ask("parts", "What answer does the system give in the example?", "They serve indian food", { want: [/indian/i] }),
    ask("compare", "Do the token representations go into the encoder?", "No, only into the decoder", { want: [/\bno\b|\bnot\b|n['’]t\b/i] }),
    none("How many layers does the encoder have?"),
    none("Which dataset was it trained on?"),
  ] },
  { file: "1802.07222v1-Figure2-1", id: "Network system", caption: "Overview of 007 architecture", questions: [
    ask("parts", "What sends data to the analysis agent?", "The pre-processor", { want: [/pre-?processor/i] }),
    ask("parts", "What comes right after TCP monitoring?", "Path discovery", { want: [/path discovery/i] }),
    ask("parts", "What does path discovery exchange data with outside the host?", "The software load balancer", { want: [/load balancer|\bSLB\b/i] }),
    none("How long does path discovery take?"),
    none("How many servers are in the network?"),
  ] },
  { file: "1805.08751v2-Figure3-1", id: "Small graph", caption: "Relationships of Articles, Creators and Subjects.", questions: [
    ask("parts", "Which circles does u2 point to?", "n2 and n3", { want: [/n[_{ ]*[2₂]/i, /n[_{ ]*[3₃]/i], not: [/n[_{ ]*[14₁₄]/i] }),
    ask("parts", "Which circles point to s1?", "n1 and n3", { want: [/n[_{ ]*[1₁]/i, /n[_{ ]*[3₃]/i], not: [/n[_{ ]*[24₂₄]/i] }),
    ask("parts", "Which circles point to s3?", "n2 and n4", { want: [/n[_{ ]*[2₂]/i, /n[_{ ]*[4₄]/i], not: [/n[_{ ]*[13₁₃]/i] }),
    ask("parts", "How many circles are there?", "Four", { want: [/\bfour\b|\b4\b/i] }),
    none("How many words does n1 have?"),
    none("What weight does the arrow from n1 to s1 have?"),
  ] },
];

export const PAPER_FIGURES: FigureCase[] = CASES.map(({ file, ...f }) => ({ ...f, picture: pictures[`./paper-figures/${file}.png`] ?? "" }));
