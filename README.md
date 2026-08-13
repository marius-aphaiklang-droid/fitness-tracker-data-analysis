# Fitness Tracker Data Analysis

A Python data-analysis coursework project completed at Noroff as part of **Data Analysis with Python**. The project received **Grade B**.

The goal was to preprocess multiple fitness-tracker datasets, connect them through a common user ID, generate a synthetic user table, explore each dataset, and combine datasets to look for useful relationships between activity, sleep, steps and calories.

## What the project covers

- Cleaning CSV data with Python and pandas
- Handling missing IDs, dates and numeric values
- Generating synthetic user metadata with Faker
- Exploratory data analysis in Jupyter Notebook
- Visualising steps, calories, sleep, weight and activity
- Combining datasets by user ID/date
- Comparing steps vs. calories
- Comparing sleep vs. activity/steps
- Writing short interpretations of the findings

## Files

- `data_processing.py` — preprocessing and user-generation functions
- `fitness_eda.ipynb` — exploratory data analysis and visualisations
- `users.csv` — generated example user metadata for the showcase repository
- `requirements.txt` — Python dependencies

## Original source datasets

The coursework used these supplied CSV files:

- `sleep_record.csv`
- `weight_log.csv`
- `daily_calories.csv`
- `daily_activities.csv`
- `daily_steps.csv`

The original source datasets are not included in this public showcase repository. The notebook and processing script are structured around those filenames.

## Tools

Python, pandas, matplotlib, Jupyter Notebook and Faker.

## About this repository

This repository is a cleaned-up showcase reconstruction of my Noroff coursework project for portfolio purposes. It keeps the same project structure and analysis topics while avoiding redistribution of the original supplied datasets.
