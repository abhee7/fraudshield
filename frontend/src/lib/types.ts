export type ModelResult = {
    name: string;
    family: 'linear' | 'tree' | 'unsupervised';
    cv_pr_auc: number | null;
    cv_pr_auc_std: number | null;
    pr_auc: number;
    roc_auc: number;
    threshold: number;
    tp: number;
    fp: number;
    fn: number;
    tn: number;
    precision: number;
    recall: number;
    f1: number;
    f2: number;
    missed_amount: number;
    cost: number; // amount-based: money lost to missed frauds + false-alarm review cost
    cost_fixed: number; // flat cost per missed fraud
};

export type Point = { x: number; y: number };

export type SweepPoint = { t: number; tp: number; fp: number; fn: number; tn: number; fn_amount: number };

export type Reliability = { points: { pred: number; observed: number; n: number }[]; brier: number };

export type Metrics = {
    dataset: {
        source: 'kaggle';
        rows: number;
        frauds: number;
        fraud_rate: number;
        test_rows: number;
        test_frauds: number;
        test_fraud_amount: number;
        features: string[];
    };
    costs: { fn: number; fp: number; mode: 'amount' | 'fixed' };
    baseline: { always_legit_accuracy: number; always_legit_recall: number; cost: number; cost_fixed: number };
    best_model: string;
    threshold: number;
    models: ModelResult[];
    curves: { pr: Record<string, Point[]>; roc: Record<string, Point[]> };
    threshold_sweep: SweepPoint[];
    importance: { feature: string; value: number }[];
    tuning: {
        n_iter: number;
        cv_folds: number;
        scoring: string;
        best_score: number;
        default_score: number;
        best_params: Record<string, number>;
        top_trials: { params: Record<string, number>; mean: number; std: number }[];
    };
    calibration: { uncalibrated: Reliability; calibrated: Reliability };
    eda: {
        class_counts: { legit: number; fraud: number };
        amount_hist: { bin: string; legit: number; fraud: number }[];
        feature_shift: { feature: string; shift: number }[];
        hourly: { hour: number; legit: number; fraud: number }[];
        amount_stats: { legit_median: number; fraud_median: number; legit_mean: number; fraud_mean: number };
    };
};

export type Sample = { label: 'fraud' | 'legit'; score: number; transaction: Record<string, number> };

export type Prediction = {
    probability: number;
    is_fraud: boolean;
    threshold: number;
    risk: 'low' | 'medium' | 'high';
    model: string;
    expected_loss: number;
    review_cost: number;
    review_recommended: boolean;
};

export type Explanation = {
    base_value: number;
    probability: number;
    contributions: { feature: string; contribution: number; value: number }[];
};

export type BatchItem = {
    row: number;
    time: number;
    amount: number;
    probability: number;
    flagged: boolean;
    expected_loss: number;
    reasons: { feature: string; contribution: number }[];
};

export type BatchResult = {
    summary: {
        rows: number;
        flagged: number;
        flagged_rate: number;
        flagged_amount: number;
        expected_loss_flagged: number;
        threshold: number;
        shown: number;
    };
    items: BatchItem[];
    evaluation: null | {
        tp: number;
        fp: number;
        fn: number;
        tn: number;
        precision: number;
        recall: number;
        fraud_amount_caught: number;
        fraud_amount_missed: number;
    };
};
