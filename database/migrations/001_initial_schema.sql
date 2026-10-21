-- ============================================================================
-- Migration 001: Initial Relational Schema
-- Noventiq Malaysia Pipeline Tracker App
-- Compatible with Azure SQL Database & SQLite
-- ============================================================================

-- 1. Teams Table (Strictly Eddie, Lily, Edwin)
CREATE TABLE IF NOT EXISTS Teams (
  TeamID INT PRIMARY KEY,
  TeamLeaderName VARCHAR(50) NOT NULL UNIQUE,
  IsActive BIT DEFAULT 1
);

INSERT OR IGNORE INTO Teams (TeamID, TeamLeaderName, IsActive) VALUES 
(1, 'Eddie', 1),
(2, 'Lily', 1),
(3, 'Edwin', 1);

-- 2. Pipeline Deals Table (1,664+ Active Deals)
CREATE TABLE IF NOT EXISTS PipelineDeals (
  DealID VARCHAR(50) PRIMARY KEY,
  Status VARCHAR(30) DEFAULT 'Won',
  ShipDate VARCHAR(20),
  OwnerAM VARCHAR(100) NOT NULL,
  TeamLeader VARCHAR(50) NOT NULL,
  SolutionSales VARCHAR(100),
  CustomerName VARCHAR(250) NOT NULL,
  OpportunityName VARCHAR(300) NOT NULL,
  CommitLevel VARCHAR(50) NOT NULL, -- Committed, Committed At Risk, Upside, Uncommitted
  SolutionFamily VARCHAR(100) NOT NULL,
  Quarter VARCHAR(10) NOT NULL, -- Q1, Q2, Q3, Q4
  Revenue DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  GrossProfit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  MarginPct DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  PromotedFromOppID VARCHAR(50),
  UpdatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  UpdatedBy VARCHAR(200)
);

-- 3. Opportunities Table (Prospective & Competitor Ingestions)
CREATE TABLE IF NOT EXISTS Opportunities (
  OppID VARCHAR(50) PRIMARY KEY,
  Status VARCHAR(30) DEFAULT 'Open',
  ShipDate VARCHAR(20),
  OwnerAM VARCHAR(100) NOT NULL,
  TeamLeader VARCHAR(50) NOT NULL,
  SolutionSales VARCHAR(100),
  CustomerName VARCHAR(250) NOT NULL,
  OpportunityName VARCHAR(300) NOT NULL,
  Stage VARCHAR(50) NOT NULL, -- Open, Committed at Risk, Committed, Confirmed
  SolutionFamily VARCHAR(100) NOT NULL,
  Quarter VARCHAR(10) NOT NULL,
  Revenue DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  GrossProfit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  MarginPct DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  IsPromoted BIT DEFAULT 0,
  ImportBatchID VARCHAR(50),
  UpdatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. Audit Logs Table (Append-only)
CREATE TABLE IF NOT EXISTS AuditLogs (
  AuditID INTEGER PRIMARY KEY AUTOINCREMENT,
  EntityType VARCHAR(50) NOT NULL,
  EntityID VARCHAR(50) NOT NULL,
  Action VARCHAR(50) NOT NULL, -- CREATE, UPDATE, PROMOTE, INGEST
  OldValuesJson TEXT,
  NewValuesJson TEXT,
  ChangedBy VARCHAR(200) NOT NULL,
  ChangedAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for Universal Filter Performance
CREATE INDEX IF NOT EXISTS idx_pipeline_am ON PipelineDeals (OwnerAM);
CREATE INDEX IF NOT EXISTS idx_pipeline_team ON PipelineDeals (TeamLeader);
CREATE INDEX IF NOT EXISTS idx_pipeline_quarter ON PipelineDeals (Quarter);
CREATE INDEX IF NOT EXISTS idx_pipeline_commit ON PipelineDeals (CommitLevel);
CREATE INDEX IF NOT EXISTS idx_pipeline_family ON PipelineDeals (SolutionFamily);
